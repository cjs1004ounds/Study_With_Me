import shutil
import subprocess
from io import BytesIO

import pytest
from PIL import Image

from app.generators.analyzers import dominant_colors, parse_profile_json
from app.generators.base import GenerationError
from app.generators.comfyui import collect_outputs, fill_template


def make_png(color, size=(120, 120), background=(255, 255, 255)) -> bytes:
    image = Image.new("RGB", size, background)
    image.paste(Image.new("RGB", (80, 80), color), (20, 20))
    buffer = BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def test_dominant_colors_ignore_white_background():
    primary = dominant_colors(make_png((60, 140, 220)))[0]
    r, g, b = (int(primary[i : i + 2], 16) for i in (1, 3, 5))
    assert b > r and b > g


def test_parse_profile_json_fills_missing_lines():
    text = (
        '분석 결과입니다. {"summary": "푸른 고양이", "palette": {"primary": "#3366CC"}, "lines": {"start": ["하자!"]}}'
    )
    profile = parse_profile_json(text, "나비")

    assert profile["summary"] == "푸른 고양이"
    assert profile["palette"]["primary"] == "#3366cc"
    assert profile["lines"]["start"] == ["하자!"]
    assert profile["lines"]["rest"]


@pytest.mark.parametrize("text", ["JSON이 없습니다", '{"palette": {"primary": "blue"}}'])
def test_parse_profile_json_rejects_bad_output(text):
    with pytest.raises(GenerationError):
        parse_profile_json(text, "나비")


def test_fill_template_keeps_types_and_replaces_inside_strings():
    template = {
        "3": {"inputs": {"seed": "{{SEED}}", "text": "{{PROMPT}}, best quality", "image": "{{SOURCE_IMAGE}}"}},
        "9": {"inputs": {"list": ["{{SEED}}", 1]}},
    }
    filled = fill_template(template, {"SEED": 42, "PROMPT": "a cat", "SOURCE_IMAGE": "cat.png"})

    assert filled["3"]["inputs"] == {"seed": 42, "text": "a cat, best quality", "image": "cat.png"}
    assert filled["9"]["inputs"]["list"] == [42, 1]


def test_collect_outputs_finds_videos_and_images():
    outputs = {
        "12": {"gifs": [{"filename": "loop.mp4", "subfolder": "", "type": "output"}]},
        "15": {"images": [{"filename": "preview.png"}]},
    }
    assert [item["filename"] for item in collect_outputs(outputs, ("gifs",))] == ["loop.mp4"]
    assert len(collect_outputs(outputs, ("gifs", "images"))) == 2


def test_s3_storage_treats_empty_values_as_unset(monkeypatch):
    from app import storage
    from app.config import get_settings

    monkeypatch.setenv("STORAGE_BACKEND", "s3")
    monkeypatch.setenv("S3_ENDPOINT_URL", "")
    monkeypatch.setenv("S3_PUBLIC_URL", "")
    monkeypatch.setenv("S3_ACCESS_KEY", "")
    monkeypatch.setenv("S3_BUCKET", "study-bucket")
    monkeypatch.setenv("S3_REGION", "ap-northeast-2")
    get_settings.cache_clear()
    storage.get_storage.cache_clear()
    try:
        s3 = storage.get_storage()
        assert s3.url("a/b.png") == "https://study-bucket.s3.ap-northeast-2.amazonaws.com/a/b.png"
    finally:
        get_settings.cache_clear()
        storage.get_storage.cache_clear()


def test_color_name_reads_main_hue():
    from app.generators.analyzers import color_name

    assert color_name("#7cbf6e") == "초록빛"
    assert color_name("#f5a04a") == "주황빛"
    assert color_name("#8a5a3a") == "갈색"
    assert color_name("#888888") == "회색"


@pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg가 없으면 건너뛴다")
def test_transcode_fills_frames_up_to_30fps(tmp_path):
    from app.generators.media import transcode

    source = tmp_path / "in.mp4"
    subprocess.run(
        [
            "ffmpeg",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            "testsrc=size=320x180:rate=16",
            "-t",
            "1",
            "-pix_fmt",
            "yuv420p",
            str(source),
        ],
        check=True,
    )
    webm, mp4 = transcode(source, tmp_path / "out", width=320)

    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "stream=r_frame_rate", "-of", "csv=p=0", str(tmp_path / "out.mp4")],
        capture_output=True,
        text=True,
        check=True,
    )
    assert webm and mp4
    assert probe.stdout.strip() == "30/1"
