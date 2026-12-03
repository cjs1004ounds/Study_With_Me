"""이미 만든 무대 캐릭터 영상의 배경 빼기와 책상선 정리를 지금 방식으로 다시 한다.

돈이 드는 생성은 다시 하지 않는다.
- 배경을 빼기 전의 원본 영상이 남아 있으면 원본에서 배경을 다시 뺀다.
- 없으면(원본을 남기기 전에 만든 캐릭터) 저장된 영상(색과 투명도를 쌓은 mp4)의 책상선 근처만 다시 정리한다.
고친 영상은 새 이름으로 올리고 옛 파일은 지운다.

    python -m app.tools.restage <캐릭터 id>    # 한 캐릭터
    python -m app.tools.restage --all          # 아직 고치지 않은 무대 캐릭터 전부
    python -m app.tools.restage --all --dry-run
    python -m app.tools.restage --all --force  # 이미 고친 캐릭터도 다시 (배경 빼기를 또 고쳤을 때)
"""

import argparse
import logging
import sys
import tempfile
from pathlib import Path
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import SessionLocal
from ..generators.stage import SEAM_VERSION, key_clip, refinish_clip
from ..generators.stage_generator import stage_meta
from ..models import Asset, AssetType, Character
from ..storage import Storage, get_storage, public_key

logger = logging.getLogger(__name__)

MODES = (("study", AssetType.STUDY_LOOP), ("break", AssetType.BREAK_LOOP))


def _selected(character: Character, asset_type: str, content_type: str | None = None) -> Asset | None:
    for asset in reversed(character.assets):
        if asset.type == asset_type and asset.selected and (content_type is None or asset.content_type == content_type):
            return asset
    return None


def needs_restage(character: Character, force: bool = False) -> bool:
    cutout = _selected(character, AssetType.CUTOUT)
    meta = (cutout.meta or {}) if cutout else {}
    if meta.get("style") != "stage":
        return False
    return force or any((meta.get(mode) or {}).get("seam", 0) < SEAM_VERSION for mode, _ in MODES)


def _raw_clips(character: Character) -> dict[str, Asset]:
    return {
        (asset.meta or {}).get("mode"): asset
        for asset in character.assets
        if asset.type == AssetType.RAW_LOOP and asset.selected
    }


def _from_raw(storage: Storage, raws: dict[str, Asset], tmp: Path) -> dict[str, tuple[bytes, bytes, dict]]:
    """원본 영상에서 배경을 다시 뺀다. 휴식 영상이 없으면(만들다 실패해서 공부 영상을 같이 썼으면) 공부 영상을 쓴다."""
    results: dict[str, tuple[bytes, bytes, dict]] = {}
    center = None
    for mode, _ in MODES:
        raw = raws.get(mode) or raws["study"]
        path = tmp / f"{mode}-raw.mp4"
        path.write_bytes(storage.read(raw.storage_key))
        # 두 영상이 같은 자리에 앉도록 공부 영상에서 구한 가운데를 휴식 영상에도 쓴다.
        clip = key_clip(path, tmp / mode, center)
        if center is None:
            center = clip.center_x + clip.offset_x
        results[mode] = (clip.stacked_mp4, clip.first_png, stage_meta(clip))
    return results


def _from_keyed(storage: Storage, character: Character, meta: dict, tmp: Path) -> dict[str, tuple[bytes, bytes, dict]]:
    """저장된 영상의 책상선 근처만 다시 정리한다."""
    results: dict[str, tuple[bytes, bytes, dict]] = {}
    for mode, asset_type in MODES:
        clip = dict(meta.get(mode) or {})
        loop = _selected(character, asset_type, "video/mp4")
        if loop is None or "edge" not in clip:
            continue
        work = tmp / mode
        work.mkdir()
        mp4, first_png = refinish_clip(storage.read(loop.storage_key), work, int(clip["edge"]))
        results[mode] = (mp4, first_png, {**clip, "seam": SEAM_VERSION})
    return results


def restage_character(db: Session, storage: Storage, character: Character, force: bool = False) -> list[str]:
    """고친 영상을 올리고 저장된 정보를 바꾼다. 바꾼 파일 이름을 돌려준다. 지울 옛 파일은 커밋한 뒤에 지운다."""
    cutout = _selected(character, AssetType.CUTOUT)
    if cutout is None or not needs_restage(character, force):
        return []
    meta = dict(cutout.meta or {})
    raws = _raw_clips(character)
    with tempfile.TemporaryDirectory() as tmp:
        if "study" in raws:
            results = _from_raw(storage, raws, Path(tmp))
        else:
            results = _from_keyed(storage, character, meta, Path(tmp))

    replaced: list[tuple[Asset, str]] = []
    for mode, asset_type in MODES:
        loop = _selected(character, asset_type, "video/mp4")
        if mode not in results or loop is None:
            continue
        mp4, first_png, clip_meta = results[mode]
        key = public_key(f"characters/{character.id}/{loop.id}-{mode}-seam{SEAM_VERSION}-{uuid4().hex[:6]}.mp4")
        storage.save(key, mp4, "video/mp4")
        replaced.append((loop, loop.storage_key))
        loop.storage_key = key
        meta[mode] = clip_meta
        if mode == "study":
            key = public_key(f"characters/{character.id}/{cutout.id}-cutout-seam{SEAM_VERSION}-{uuid4().hex[:6]}.png")
            storage.save(key, first_png, "image/png")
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
    parser.add_argument("--force", action="store_true", help="이미 고친 캐릭터도 다시 한다")
    args = parser.parse_args(argv)
    if not args.all and not args.character_id:
        parser.error("캐릭터 id나 --all 중 하나를 주세요.")

    logging.basicConfig(level=logging.INFO, format="%(message)s")
    storage = get_storage()
    with SessionLocal() as db:
        query = select(Character)
        if not args.all:
            query = query.where(Character.id == args.character_id)
        characters = [character for character in db.scalars(query) if needs_restage(character, args.force)]
        if not characters:
            print("고칠 캐릭터가 없어요.")
            return 0
        for character in characters:
            source = "원본 영상에서" if "study" in _raw_clips(character) else "저장된 영상에서"
            if args.dry_run:
                print(f"고칠 캐릭터: {character.id} {character.name} ({source})")
                continue
            print(f"고치는 중: {character.id} {character.name} ({source})")
            for key in restage_character(db, storage, character, args.force):
                print(f"  새 파일: {key}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
