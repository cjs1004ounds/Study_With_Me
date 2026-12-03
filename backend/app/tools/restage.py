"""이미 만든 무대 캐릭터 영상의 책상선 근처를 지금 방식으로 다시 정리한다.

돈이 드는 생성은 다시 하지 않는다. 저장된 영상(색과 투명도를 쌓은 mp4)을 내려받아 고친 뒤 새 이름으로 올린다.

    python -m app.tools.restage <캐릭터 id>    # 한 캐릭터
    python -m app.tools.restage --all          # 아직 고치지 않은 무대 캐릭터 전부
    python -m app.tools.restage --all --dry-run
"""

import argparse
import logging
import sys
import tempfile
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import SessionLocal
from ..generators.stage import SEAM_VERSION, refinish_clip
from ..models import Asset, AssetType, Character
from ..storage import Storage, get_storage, public_key

logger = logging.getLogger(__name__)

MODES = (("study", AssetType.STUDY_LOOP), ("break", AssetType.BREAK_LOOP))


def _selected(character: Character, asset_type: str, content_type: str | None = None) -> Asset | None:
    for asset in reversed(character.assets):
        if asset.type == asset_type and asset.selected and (content_type is None or asset.content_type == content_type):
            return asset
    return None


def needs_restage(character: Character) -> bool:
    cutout = _selected(character, AssetType.CUTOUT)
    meta = (cutout.meta or {}) if cutout else {}
    if meta.get("style") != "stage":
        return False
    return any((meta.get(mode) or {}).get("seam", 0) < SEAM_VERSION for mode, _ in MODES)


def restage_character(db: Session, storage: Storage, character: Character) -> list[str]:
    """고친 영상을 올리고 저장된 정보를 바꾼다. 바꾼 파일 이름을 돌려준다. 지울 옛 파일은 커밋한 뒤에 지운다."""
    cutout = _selected(character, AssetType.CUTOUT)
    if cutout is None or not needs_restage(character):
        return []
    meta = dict(cutout.meta or {})
    replaced: list[tuple[Asset, str]] = []
    first_study_png = b""
    with tempfile.TemporaryDirectory() as tmp:
        for mode, asset_type in MODES:
            clip = dict(meta.get(mode) or {})
            loop = _selected(character, asset_type, "video/mp4")
            if loop is None or "edge" not in clip:
                continue
            work = Path(tmp) / mode
            work.mkdir()
            mp4, first_png = refinish_clip(storage.read(loop.storage_key), work, int(clip["edge"]))
            if mode == "study":
                first_study_png = first_png
            key = public_key(f"characters/{character.id}/{loop.id}-{mode}-seam{SEAM_VERSION}.mp4")
            storage.save(key, mp4, "video/mp4")
            replaced.append((loop, loop.storage_key))
            loop.storage_key = key
            meta[mode] = {**clip, "seam": SEAM_VERSION}

    if first_study_png:
        key = public_key(f"characters/{character.id}/{cutout.id}-cutout-seam{SEAM_VERSION}.png")
        storage.save(key, first_study_png, "image/png")
        replaced.append((cutout, cutout.storage_key))
        cutout.storage_key = key
    # JSON 값은 새 dict로 바꿔야 바뀐 것으로 저장된다.
    cutout.meta = meta
    db.commit()

    for _, old_key in replaced:
        try:
            storage.delete(old_key)
        except Exception:  # noqa: BLE001 지우지 못해도 고친 영상은 이미 쓰이고 있다.
            logger.warning("could not delete the old file %s", old_key)
    return [asset.storage_key for asset, _ in replaced]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="무대 캐릭터 영상의 책상선 근처를 다시 정리한다.")
    parser.add_argument("character_id", nargs="?", help="고칠 캐릭터의 id")
    parser.add_argument("--all", action="store_true", help="아직 고치지 않은 무대 캐릭터 전부")
    parser.add_argument("--dry-run", action="store_true", help="고칠 캐릭터만 보여 주고 바꾸지 않는다")
    args = parser.parse_args(argv)
    if not args.all and not args.character_id:
        parser.error("캐릭터 id나 --all 중 하나를 주세요.")

    logging.basicConfig(level=logging.INFO, format="%(message)s")
    storage = get_storage()
    with SessionLocal() as db:
        query = select(Character)
        if not args.all:
            query = query.where(Character.id == args.character_id)
        characters = [character for character in db.scalars(query) if needs_restage(character)]
        if not characters:
            print("고칠 캐릭터가 없어요.")
            return 0
        for character in characters:
            if args.dry_run:
                print(f"고칠 캐릭터: {character.id} {character.name}")
                continue
            print(f"고치는 중: {character.id} {character.name}")
            for key in restage_character(db, storage, character):
                print(f"  새 파일: {key}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
