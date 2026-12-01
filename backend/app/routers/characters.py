import contextlib
from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status
from sqlalchemy import select

from ..config import get_settings
from ..deps import ClientId, DbSession, StorageDep
from ..images import InvalidImage, normalize_upload
from ..models import Asset, AssetType, Character
from ..schemas import CharacterOut, CharacterSummary, CharacterUpdate
from ..serializers import character_out, character_summary

router = APIRouter(prefix="/api/characters", tags=["characters"])

THEMES = {"my-room", "classroom", "cafe", "library"}


def get_owned_character(db: DbSession, character_id: str, client_id: str) -> Character:
    character = db.get(Character, character_id)
    if character is None or character.owner_id != client_id:
        raise HTTPException(status_code=404, detail="캐릭터를 찾을 수 없습니다.")
    return character


@router.get("", response_model=list[CharacterSummary])
def list_characters(db: DbSession, client_id: ClientId, storage: StorageDep):
    characters = db.scalars(
        select(Character).where(Character.owner_id == client_id).order_by(Character.created_at.desc())
    ).all()
    return [character_summary(character, storage) for character in characters]


@router.post("", response_model=CharacterOut, status_code=status.HTTP_201_CREATED)
async def create_character(
    db: DbSession,
    client_id: ClientId,
    storage: StorageDep,
    name: Annotated[str, Form(min_length=1, max_length=40)],
    images: Annotated[list[UploadFile], File(description="캐릭터 이미지 1~3장")],
    rights_confirmed: Annotated[bool, Form()],
    personality: Annotated[str, Form(max_length=500)] = "",
    theme: Annotated[str, Form()] = "my-room",
):
    settings = get_settings()

    if not rights_confirmed:
        raise HTTPException(status_code=400, detail="직접 만들었거나 사용 권리가 있는 이미지만 올릴 수 있습니다.")
    if not 1 <= len(images) <= settings.max_upload_images:
        detail = f"이미지는 1장부터 {settings.max_upload_images}장까지 올릴 수 있습니다."
        raise HTTPException(status_code=400, detail=detail)
    if theme not in THEMES:
        raise HTTPException(status_code=400, detail="지원하지 않는 방 테마입니다.")

    normalized = []
    for upload in images:
        raw = await upload.read()
        try:
            normalized.append(normalize_upload(raw, settings.max_upload_mb * 1024 * 1024))
        except InvalidImage as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    character = Character(
        owner_id=client_id,
        name=name.strip(),
        personality=personality.strip(),
        theme=theme,
        rights_confirmed=True,
    )
    db.add(character)
    db.flush()

    for index, image in enumerate(normalized):
        key = f"characters/{character.id}/source-{index}.png"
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
def get_character(character_id: str, db: DbSession, client_id: ClientId, storage: StorageDep):
    return character_out(get_owned_character(db, character_id, client_id), storage)


@router.patch("/{character_id}", response_model=CharacterOut)
def update_character(
    character_id: str,
    payload: CharacterUpdate,
    db: DbSession,
    client_id: ClientId,
    storage: StorageDep,
):
    character = get_owned_character(db, character_id, client_id)
    changes = payload.model_dump(exclude_unset=True)
    if "theme" in changes and changes["theme"] not in THEMES:
        raise HTTPException(status_code=400, detail="지원하지 않는 방 테마입니다.")
    for field, value in changes.items():
        setattr(character, field, value.strip() if isinstance(value, str) else value)
    db.commit()
    db.refresh(character)
    return character_out(character, storage)


@router.delete("/{character_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_character(character_id: str, db: DbSession, client_id: ClientId, storage: StorageDep):
    character = get_owned_character(db, character_id, client_id)
    keys = [asset.storage_key for asset in character.assets]
    db.delete(character)
    db.commit()
    # 파일 정리에 실패해도 캐릭터 삭제 자체는 끝난 것으로 본다.
    for key in keys:
        with contextlib.suppress(Exception):
            storage.delete(key)
