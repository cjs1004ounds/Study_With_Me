"""캐릭터 생성 단계 전환 규칙.

분석 → 프로필 확인 → 피규어 생성 → 피규어 선택 → 루프 생성 → 미리보기 확인 → 완료
비용이 큰 루프 생성 전에 사용자가 프로필과 피규어를 먼저 확정하도록 단계를 나눈다.
"""

import contextlib

from fastapi import HTTPException
from sqlalchemy.orm import Session

from ..generators.profile import CharacterProfile
from ..models import AssetType, Character, CharacterStatus, GenerationJob, User
from ..storage import Storage
from ..usage import use_video
from .queue import enqueue

S = CharacterStatus

# 각 단계를 다시 실행할 때 지워야 하는 결과물
STEP_OUTPUTS = {
    "analyze": (),
    "figure": (
        AssetType.FIGURE,
        AssetType.STUDY_LOOP,
        AssetType.BREAK_LOOP,
        AssetType.POSTER,
        AssetType.ICON,
        AssetType.RAW_LOOP,
    ),
    "loops": (
        AssetType.STUDY_LOOP,
        AssetType.BREAK_LOOP,
        AssetType.POSTER,
        AssetType.ICON,
        AssetType.CUTOUT,
        AssetType.RAW_LOOP,
    ),
}

STEP_STATUS = {"analyze": S.ANALYZING, "figure": S.GENERATING_FIGURE, "loops": S.GENERATING_LOOPS}

# 어떤 상태에서 어떤 단계를 (다시) 시작할 수 있는지
ALLOWED_FROM = {
    "analyze": {S.DRAFT, S.REVIEW_PROFILE, S.FAILED},
    "figure": {S.REVIEW_PROFILE, S.PICK_FIGURE, S.REVIEW_LOOPS, S.READY, S.FAILED},
    "loops": {S.PICK_FIGURE, S.REVIEW_LOOPS, S.READY, S.FAILED},
}


def _conflict(message: str) -> HTTPException:
    return HTTPException(status_code=409, detail=message)


def _clear_outputs(db: Session, character: Character, step: str, storage: Storage) -> None:
    for asset in list(character.assets):
        if asset.type in STEP_OUTPUTS[step]:
            character.assets.remove(asset)
            db.delete(asset)
            with contextlib.suppress(Exception):
                storage.delete(asset.storage_key)


def start_step(
    db: Session, character: Character, step: str, storage: Storage, user: User | None = None
) -> GenerationJob:
    if step not in ALLOWED_FROM:
        raise HTTPException(status_code=400, detail="알 수 없는 단계예요.")
    if character.status not in ALLOWED_FROM[step]:
        raise _conflict("지금은 이 단계를 실행할 수 없어요.")
    if step == "loops" and not any(a.type == AssetType.FIGURE and a.selected for a in character.assets):
        raise _conflict("먼저 피규어 이미지를 골라 주세요.")
    if step in ("figure", "loops") and not character.profile:
        raise _conflict("먼저 캐릭터 분석을 마쳐 주세요.")

    # 영상을 만들 때마다 돈이 드는 생성기라면 이번 달 예산을 먼저 확인한다.
    if step == "loops" and user is not None:
        use_video(db, user, character.id)

    _clear_outputs(db, character, step, storage)
    job = GenerationJob(step=step)
    character.jobs.append(job)
    character.status = STEP_STATUS[step]
    character.error = None
    db.commit()
    db.refresh(job)
    enqueue(job.id)
    db.refresh(character)
    return job


def update_profile(db: Session, character: Character, profile: CharacterProfile) -> None:
    if character.status not in {S.REVIEW_PROFILE, S.PICK_FIGURE, S.REVIEW_LOOPS, S.READY}:
        raise _conflict("분석이 끝난 뒤에 프로필을 수정할 수 있어요.")
    character.profile = profile.model_dump()
    db.commit()


def select_figure(db: Session, character: Character, asset_id: str) -> None:
    if character.status not in {S.PICK_FIGURE, S.REVIEW_LOOPS, S.READY}:
        raise _conflict("지금은 피규어를 고를 수 없어요.")
    figures = [asset for asset in character.assets if asset.type == AssetType.FIGURE]
    if asset_id not in {asset.id for asset in figures}:
        raise HTTPException(status_code=404, detail="피규어 이미지를 찾을 수 없어요.")
    for asset in figures:
        asset.selected = asset.id == asset_id
    db.commit()


def approve(db: Session, character: Character) -> None:
    if character.status not in {S.REVIEW_LOOPS, S.READY}:
        raise _conflict("루프 영상을 확인한 뒤에 완료할 수 있어요.")
    character.status = S.READY
    db.commit()


def retry(db: Session, character: Character, storage: Storage, user: User | None = None) -> GenerationJob:
    if character.status != S.FAILED:
        raise _conflict("실패한 작업만 다시 시도할 수 있어요.")
    failed = next((job for job in reversed(character.jobs) if job.status == "failed"), None)
    step = failed.step if failed else "analyze"
    return start_step(db, character, step, storage, user)
