"""이미 만든 무대 캐릭터 영상을 다시 정리하는 관리용 명령"""

import numpy as np
import pytest

from app.db import SessionLocal
from app.generators.stage import SEAM_VERSION, _write_stacked
from app.models import Asset, AssetType, Character, CharacterStatus
from app.storage import get_storage, private_key, public_key
from app.tools import restage

W, H, EDGE = 80, 60, 44


def old_clip(tmp_path) -> bytes:
    """예전 방식으로 만든 영상: 책상선 바로 위가 네모나게 파인 몸과, 책상선 아래로 깊이 내려온 손"""

    def frames():
        for _ in range(6):
            color = np.full((H, W, 3), (60, 66, 120), dtype=np.uint8)
            alpha = np.zeros((H, W), dtype=np.float32)
            alpha[10:EDGE, 10:70] = 1.0
            alpha[EDGE - 4 : EDGE, 50:62] = 0.0  # 파인 자리
            alpha[EDGE : EDGE + 10, 20:34] = 1.0  # 손
            color[EDGE : EDGE + 10, 20:34] = (250, 225, 205)
            alpha[EDGE : EDGE + 2, 40:48] = 1.0  # 얕게 걸친 소매 끝
            yield color, alpha

    mp4, _ = _write_stacked(frames(), tmp_path / "old.mp4", W, H, 24)
    return mp4


def raw_stage_clip() -> bytes:
    """배경을 빼기 전의 원본 영상 (초록 배경, 자홍 책상)"""
    import subprocess
    import tempfile
    from pathlib import Path

    from tests.test_stage import stage_frame

    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        for index in range(6):
            stage_frame(shift=(index % 3) - 1).save(folder / f"f{index:02d}.png")
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-framerate", "24", "-i", str(folder / "f%02d.png"),
             "-c:v", "libx264", "-crf", "12", "-pix_fmt", "yuv420p", str(folder / "raw.mp4")],
            check=True,
        )  # fmt: skip
        return (folder / "raw.mp4").read_bytes()


@pytest.fixture
def stage_character(client, tmp_path):
    storage = get_storage()
    data = old_clip(tmp_path)
    meta = {"style": "stage"}
    with SessionLocal() as db:
        character = Character(owner_id="u:test", name="나비", status=CharacterStatus.READY)
        db.add(character)
        db.flush()
        for mode, asset_type in (("study", AssetType.STUDY_LOOP), ("break", AssetType.BREAK_LOOP)):
            key = public_key(f"characters/{character.id}/{mode}.mp4")
            storage.save(key, data, "video/mp4")
            character.assets.append(Asset(type=asset_type, storage_key=key, content_type="video/mp4", selected=True))
            meta[mode] = {"width": W, "height": H, "edge": EDGE, "center_x": 40.0, "fps": 24, "frames": 6}
        key = public_key(f"characters/{character.id}/cutout.png")
        storage.save(key, b"png", "image/png")
        character.assets.append(
            Asset(type=AssetType.CUTOUT, storage_key=key, content_type="image/png", selected=True, meta=meta)
        )
        db.commit()
        return character.id


def decode_alpha(mp4: bytes, tmp_path) -> np.ndarray:
    import subprocess

    path = tmp_path / "check.mp4"
    path.write_bytes(mp4)
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-f", "rawvideo", "-pix_fmt", "gray", "-"],
        capture_output=True,
        check=True,
    ).stdout
    return np.frombuffer(raw, dtype=np.uint8).reshape(-1, H * 2, W)[0, H:].astype(np.float32) / 255


def test_restage_fixes_the_desk_line_and_marks_the_clips(stage_character, tmp_path):
    storage = get_storage()
    with SessionLocal() as db:
        character = db.get(Character, stage_character)
        old_keys = {asset.type: asset.storage_key for asset in character.assets}
        assert restage.needs_restage(character)

        changed = restage.restage_character(db, storage, character)

        assert len(changed) == 3
        loop = next(asset for asset in character.assets if asset.type == AssetType.STUDY_LOOP)
        cutout = next(asset for asset in character.assets if asset.type == AssetType.CUTOUT)
        assert loop.storage_key != old_keys[AssetType.STUDY_LOOP]
        assert cutout.meta["study"]["seam"] == SEAM_VERSION and cutout.meta["break"]["seam"] == SEAM_VERSION
        assert not restage.needs_restage(character)

        alpha = decode_alpha(storage.read(loop.storage_key), tmp_path)
        # 파인 자리는 메워지고, 손은 남고, 얕게 걸친 소매 끝은 책상선에서 끊긴다.
        assert alpha[EDGE - 3, 52:60].min() > 0.8
        assert alpha[EDGE + 6, 23:31].min() > 0.8
        assert alpha[EDGE:, 41:47].max() < 0.2
        # 옛 파일은 지운다.
        with pytest.raises(FileNotFoundError):
            storage.read(old_keys[AssetType.STUDY_LOOP])

    # 다시 돌려도 바꾸지 않는다.
    with SessionLocal() as db:
        assert restage.restage_character(db, storage, db.get(Character, stage_character)) == []


def test_command_lists_and_fixes_characters(stage_character, capsys):
    assert restage.main(["--all", "--dry-run"]) == 0
    assert stage_character in capsys.readouterr().out

    assert restage.main([stage_character]) == 0
    assert "새 파일" in capsys.readouterr().out
    assert restage.main(["--all"]) == 0
    assert "고칠 캐릭터가 없어요." in capsys.readouterr().out


def test_restage_uses_the_raw_clips_when_they_were_kept(stage_character, client):
    """원본 영상이 남아 있으면 원본에서 배경을 다시 뺀다."""
    storage = get_storage()
    raw = raw_stage_clip()
    with SessionLocal() as db:
        character = db.get(Character, stage_character)
        key = private_key(f"characters/{character.id}/raw-study.mp4")
        storage.save(key, raw, "video/mp4")
        character.assets.append(
            Asset(
                type=AssetType.RAW_LOOP,
                storage_key=key,
                content_type="video/mp4",
                selected=True,
                meta={"mode": "study"},
            )
        )
        db.commit()

        restage.restage_character(db, storage, character)

        cutout = next(asset for asset in character.assets if asset.type == AssetType.CUTOUT)
        # 원본에서 다시 뺐으므로 크기와 책상선이 원본에 맞게 바뀐다. 휴식 영상은 공부 영상의 원본을 같이 쓴다.
        assert cutout.meta["study"]["width"] != W
        assert cutout.meta["break"]["edge"] == cutout.meta["study"]["edge"]
        assert cutout.meta["study"]["seam"] == SEAM_VERSION
        # 이미 고친 캐릭터는 --force를 줘야 다시 한다.
        assert restage.restage_character(db, storage, character) == []
        assert restage.restage_character(db, storage, character, force=True)


def test_raw_clips_are_not_sent_to_the_browser(stage_character, client, signup, headers):
    with SessionLocal() as db:
        character = db.get(Character, stage_character)
        character.assets.append(
            Asset(
                type=AssetType.RAW_LOOP, storage_key=private_key("x/raw.mp4"), content_type="video/mp4", selected=True
            )
        )
        db.commit()
        from app.serializers import character_out

        out = character_out(character, get_storage())
    assert all(asset.type != AssetType.RAW_LOOP for asset in out.assets)


def test_command_needs_a_character_or_all():
    with pytest.raises(SystemExit):
        restage.main([])
