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
