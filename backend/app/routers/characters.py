import contextlib
import logging
from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status
from sqlalchemy import select

from ..config import get_settings
from ..deps import CurrentUser, DbSession, RequiredUser, StorageDep
from ..generators import factory
from ..generators.base import GenerationError
from ..generators.profile import CharacterProfile
from ..generators.speech import detect_speech, lines_for
from ..images import InvalidImage, is_scene_shape, normalize_upload
from ..models import Asset, AssetType, Character
from ..pipeline import service
from ..schemas import (
    CharacterOut,
    CharacterSummary,
    CharacterUpdate,
    FigureSelect,
    LineSuggestion,
    LineSuggestionRequest,
    RegenerateRequest,
)
from ..serializers import character_out, character_summary
from ..storage import private_key
from ..usage import check_video_left, use_creation, use_line_rewrite, use_regeneration

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/characters", tags=["characters"])

THEMES = {"my-room", "classroom", "cafe", "library"}


def get_owned_character(db: DbSession, character_id: str, owner_id: str) -> Character:
    character = db.get(Character, character_id)
    if character is None or character.owner_id != owner_id:
        raise HTTPException(status_code=404, detail="캐릭터를 찾을 수 없어요.")
    return character


@router.get("", response_model=list[CharacterSummary])
def list_characters(db: DbSession, user: CurrentUser, storage: StorageDep):
    # 로그인하지 않으면 기본 캐릭터만 쓸 수 있다.
    if user is None:
        return []
    characters = db.scalars(
        select(Character).where(Character.owner_id == user.owner_key).order_by(Character.created_at.desc())
    ).all()
    return [character_summary(character, storage) for character in characters]


@router.post("", response_model=CharacterOut, status_code=status.HTTP_201_CREATED)
async def create_character(
    db: DbSession,
    user: RequiredUser,
    storage: StorageDep,
    name: Annotated[str, Form(min_length=1, max_length=40)],
    images: Annotated[list[UploadFile], File(description="캐릭터 이미지 1~3장")],
    rights_confirmed: Annotated[bool, Form()],
    personality: Annotated[str, Form(max_length=500)] = "",
    theme: Annotated[str, Form()] = "my-room",
):
    settings = get_settings()

    if not rights_confirmed:
        raise HTTPException(status_code=400, detail="직접 만들었거나 사용 권리가 있는 이미지만 올릴 수 있어요.")
    if not 1 <= len(images) <= settings.max_upload_images:
        detail = f"이미지는 1장부터 {settings.max_upload_images}장까지 올릴 수 있어요."
        raise HTTPException(status_code=400, detail=detail)
    if theme not in THEMES:
        raise HTTPException(status_code=400, detail="지원하지 않는 방 테마예요.")

    normalized = []
    for upload in images:
        raw = await upload.read()
        try:
            normalized.append(normalize_upload(raw, settings.max_upload_mb * 1024 * 1024))
        except InvalidImage as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    if settings.source_kind == "scene":
        # 장면 그림을 그대로 영상으로 만드는 방식이라, 화면에 맞는 가로 그림 한 장만 받는다.
        if len(normalized) != 1:
            raise HTTPException(status_code=400, detail="장면 그림은 한 장만 올려 주세요.")
        if not is_scene_shape(normalized[0].width, normalized[0].height):
            raise HTTPException(status_code=400, detail="가로로 긴 그림을 올려 주세요. (예: 1280x704)")

    # 하루 생성 횟수를 넘었거나 영상을 더 만들 수 없으면 여기서 멈춘다. (이미지를 저장하고 그림을 그리기 전에 확인)
    check_video_left(db, user)
    use_creation(db, user)

    character = Character(
        owner_id=user.owner_key,
        name=name.strip(),
        personality=personality.strip(),
        theme=theme,
        rights_confirmed=True,
    )
    db.add(character)
    db.flush()

    for index, image in enumerate(normalized):
        # 사용자가 올린 원본은 비공개 구역에 둔다.
        key = private_key(f"characters/{character.id}/source-{index}.png")
        storage.save(key, image.data, image.content_type)
        character.assets.append(
            Asset(
                type=AssetType.SOURCE,
                storage_key=key,
                content_type=image.content_type,
                selected=index == 0,
                meta={"width": image.width, "height": image.height},
            )
        )

    db.commit()
    db.refresh(character)
    return character_out(character, storage)


@router.get("/{character_id}", response_model=CharacterOut)
def get_character(character_id: str, db: DbSession, user: RequiredUser, storage: StorageDep):
    return character_out(get_owned_character(db, character_id, user.owner_key), storage)


@router.patch("/{character_id}", response_model=CharacterOut)
def update_character(
    character_id: str,
    payload: CharacterUpdate,
    db: DbSession,
    user: RequiredUser,
    storage: StorageDep,
):
    character = get_owned_character(db, character_id, user.owner_key)
    changes = payload.model_dump(exclude_unset=True)
    if "theme" in changes and changes["theme"] not in THEMES:
        raise HTTPException(status_code=400, detail="지원하지 않는 방 테마예요.")
    for field, value in changes.items():
        setattr(character, field, value.strip() if isinstance(value, str) else value)
    db.commit()
    db.refresh(character)
    return character_out(character, storage)


@router.delete("/{character_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_character(character_id: str, db: DbSession, user: RequiredUser, storage: StorageDep):
    character = get_owned_character(db, character_id, user.owner_key)
    keys = [asset.storage_key for asset in character.assets]
    db.delete(character)
    db.commit()
    # 파일 정리에 실패해도 캐릭터 삭제 자체는 끝난 것으로 본다.
    for key in keys:
        with contextlib.suppress(Exception):
            storage.delete(key)


@router.post("/{character_id}/generate", response_model=CharacterOut)
def start_generation(character_id: str, db: DbSession, user: RequiredUser, storage: StorageDep):
    """업로드한 이미지 분석부터 시작한다."""
    character = get_owned_character(db, character_id, user.owner_key)
    service.start_step(db, character, "analyze", storage)
    return character_out(character, storage)


@router.put("/{character_id}/profile", response_model=CharacterOut)
def update_profile(
    character_id: str,
    profile: CharacterProfile,
    db: DbSession,
    user: RequiredUser,
    storage: StorageDep,
):
    character = get_owned_character(db, character_id, user.owner_key)
    service.update_profile(db, character, profile)
    return character_out(character, storage)


@router.post("/{character_id}/profile/lines", response_model=LineSuggestion)
def suggest_lines(character_id: str, payload: LineSuggestionRequest, db: DbSession, user: RequiredUser):
    """적어 준 말투에 맞는 대사를 돌려준다. 저장하지는 않는다.

    글을 쓰는 모델이 연결돼 있으면 적어 준 말투 그대로 새로 쓰고,
    없거나 실패하거나 오늘 횟수를 다 썼으면 낱말로 읽은 말투의 기본 대사를 준다.
    """
    character = get_owned_character(db, character_id, user.owner_key)
    style = payload.speech_style.strip()

    writer = factory.get_line_writer() if style else None
    if writer and use_line_rewrite(db, user, character.id):
        try:
            lines = writer.write(character.name, style, character.personality)
            return LineSuggestion(speech_style=style[:40], lines=lines)
        except GenerationError as exc:
            logger.warning("line rewrite failed, using the basic lines: %s", exc)

    speech = detect_speech(style)
    return LineSuggestion(speech_style=speech.label, lines=lines_for(character.name, speech))


@router.post("/{character_id}/profile/confirm", response_model=CharacterOut)
def confirm_profile(character_id: str, db: DbSession, user: RequiredUser, storage: StorageDep):
    """프로필을 확정하고 피규어 이미지 후보를 만든다."""
    character = get_owned_character(db, character_id, user.owner_key)
    service.start_step(db, character, "figure", storage)
    return character_out(character, storage)


@router.post("/{character_id}/figure", response_model=CharacterOut)
def choose_figure(
    character_id: str,
    payload: FigureSelect,
    db: DbSession,
    user: RequiredUser,
    storage: StorageDep,
):
    """피규어 후보 중 하나를 고르고 루프 영상을 만든다."""
    character = get_owned_character(db, character_id, user.owner_key)
    service.select_figure(db, character, payload.asset_id)
    service.start_step(db, character, "loops", storage, user)
    return character_out(character, storage)


@router.post("/{character_id}/regenerate", response_model=CharacterOut)
def regenerate(
    character_id: str,
    payload: RegenerateRequest,
    db: DbSession,
    user: RequiredUser,
    storage: StorageDep,
):
    character = get_owned_character(db, character_id, user.owner_key)
    use_regeneration(db, user, character.id)
    service.start_step(db, character, payload.step, storage, user)
    return character_out(character, storage)


@router.post("/{character_id}/approve", response_model=CharacterOut)
def approve(character_id: str, db: DbSession, user: RequiredUser, storage: StorageDep):
    character = get_owned_character(db, character_id, user.owner_key)
    service.approve(db, character)
    return character_out(character, storage)


@router.post("/{character_id}/retry", response_model=CharacterOut)
def retry(character_id: str, db: DbSession, user: RequiredUser, storage: StorageDep):
    character = get_owned_character(db, character_id, user.owner_key)
    service.retry(db, character, storage, user)
    return character_out(character, storage)
