"""생성 작업 한 건을 실행한다. 작업 큐 종류와 관계없이 이 함수만 호출하면 된다."""

import logging
import traceback

from sqlalchemy.orm import Session

from ..db import SessionLocal
from ..generators.base import GenerationError
from ..generators.factory import get_analyzer, get_generator
from ..models import Asset, AssetType, Character, CharacterStatus, GenerationJob, utcnow
from ..storage import get_storage, private_key, public_key

logger = logging.getLogger(__name__)

NEXT_STATUS = {
    "analyze": CharacterStatus.REVIEW_PROFILE,
    "figure": CharacterStatus.PICK_FIGURE,
    "loops": CharacterStatus.REVIEW_LOOPS,
}


def run_job(job_id: str) -> None:
    db = SessionLocal()
    try:
        _run(db, job_id)
    finally:
        db.close()


def _run(db: Session, job_id: str) -> None:
    job = db.get(GenerationJob, job_id)
    if job is None or job.status != "queued":
        return
    character = job.character

    job.status = "running"
    job.started_at = utcnow()
    job.progress = 5
    db.commit()

    try:
        if job.step == "analyze":
            _analyze(db, character)
        elif job.step == "figure":
            _figures(db, character)
        elif job.step == "loops":
            _loops(db, character)
        else:
            raise GenerationError(f"알 수 없는 작업 단계예요: {job.step}")
    except Exception as exc:  # noqa: BLE001  어떤 실패든 작업 상태에 남겨야 한다.
        db.rollback()
        message = str(exc) if isinstance(exc, GenerationError) else "생성 중 문제가 생겼어요. 다시 시도해 주세요."
        if not isinstance(exc, GenerationError):
            logger.error("generation job %s failed\n%s", job_id, traceback.format_exc())
        job = db.get(GenerationJob, job_id)
        job.status = "failed"
        job.error = message
        job.finished_at = utcnow()
        job.character.status = CharacterStatus.FAILED
        job.character.error = message
        db.commit()
        return

    job.status = "done"
    job.progress = 100
    job.finished_at = utcnow()
    character.status = NEXT_STATUS[job.step]
    character.error = None
    db.commit()


def _source_images(character: Character) -> list[bytes]:
    storage = get_storage()
    return [storage.read(asset.storage_key) for asset in character.assets if asset.type == AssetType.SOURCE]


def _analyze(db: Session, character: Character) -> None:
    profile = get_analyzer().analyze(_source_images(character), character.name, character.personality)
    character.profile = profile


def _figures(db: Session, character: Character) -> None:
    from ..config import get_settings

    storage = get_storage()
    settings = get_settings()
    # 무대 그림은 한 장마다 비용이 들어서 따로 정한 수만큼만 그린다.
    count = settings.stage_figure_count if settings.generator == "stage" else settings.figure_candidates
    figures = get_generator().make_figures(character.profile or {}, _source_images(character), character.theme, count)
    for index, data in enumerate(figures):
        asset = Asset(type=AssetType.FIGURE, storage_key="", content_type="image/png", meta={"variant": index})
        character.assets.append(asset)
        db.flush()
        asset.storage_key = public_key(f"characters/{character.id}/figure-{asset.id}.png")
        storage.save(asset.storage_key, data, "image/png")


def _loops(db: Session, character: Character) -> None:
    storage = get_storage()
    figure = next(
        (asset for asset in character.assets if asset.type == AssetType.FIGURE and asset.selected),
        None,
    )
    if figure is None:
        raise GenerationError("먼저 피규어 이미지를 골라 주세요.")

    profile = dict(character.profile or {})
    profile["_figure_variant"] = (figure.meta or {}).get("variant", 0)
    loops = get_generator().make_loops(storage.read(figure.storage_key), profile, character.theme)

    outputs = [
        (AssetType.STUDY_LOOP, "study.webm", "video/webm", loops.study_webm),
        (AssetType.STUDY_LOOP, "study.mp4", "video/mp4", loops.study_mp4),
        (AssetType.BREAK_LOOP, "break.webm", "video/webm", loops.break_webm),
        (AssetType.BREAK_LOOP, "break.mp4", "video/mp4", loops.break_mp4),
        (AssetType.POSTER, "poster.jpg", "image/jpeg", loops.poster_jpg),
        (AssetType.ICON, "icon.png", "image/png", loops.icon_png),
    ]
    if loops.cutout_png:
        outputs.append((AssetType.CUTOUT, "cutout.png", "image/png", loops.cutout_png))
    for asset_type, filename, content_type, data in outputs:
        if data is None:
            continue
        meta = loops.cutout_meta if asset_type == AssetType.CUTOUT else None
        asset = Asset(type=asset_type, storage_key="", content_type=content_type, selected=True, meta=meta)
        character.assets.append(asset)
        db.flush()
        asset.storage_key = public_key(f"characters/{character.id}/{asset.id}-{filename}")
        storage.save(asset.storage_key, data, content_type)
    # 원본 영상은 화면에서 쓰지 않으니 비공개로 둔다.
    for mode, data in (loops.raw_clips or {}).items():
        asset = Asset(
            type=AssetType.RAW_LOOP, storage_key="", content_type="video/mp4", selected=True, meta={"mode": mode}
        )
        character.assets.append(asset)
        db.flush()
        asset.storage_key = private_key(f"characters/{character.id}/{asset.id}-raw-{mode}.mp4")
        storage.save(asset.storage_key, data, "video/mp4")
