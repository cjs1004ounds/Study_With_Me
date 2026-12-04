import random
from io import BytesIO

import pytest
from PIL import Image, ImageDraw

from app.images import InvalidImage, normalize_upload, remove_plain_background


def _png(image: Image.Image) -> bytes:
    buffer = BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def test_plain_background_is_removed():
    image = Image.new("RGB", (400, 400), (240, 232, 220))
    ImageDraw.Draw(image).ellipse((100, 80, 300, 360), fill=(245, 160, 74))

    result = Image.open(BytesIO(remove_plain_background(_png(image))))

    assert result.mode == "RGBA"
    # 캐릭터 크기에 맞게 잘리고, 가운데는 불투명하다.
    assert abs(result.width - 200) <= 6 and abs(result.height - 280) <= 6
    assert result.getpixel((result.width // 2, result.height // 2))[3] == 255
    assert result.getpixel((0, 0))[3] == 0


def test_busy_background_is_left_alone():
    # 사진처럼 색이 계속 바뀌는 배경
    rng = random.Random(7)
    image = Image.new("RGB", (200, 200))
    image.putdata([(rng.randrange(256), rng.randrange(256), rng.randrange(256)) for _ in range(200 * 200)])

    assert remove_plain_background(_png(image)) is None


def test_huge_image_is_rejected_before_decoding():
    """파일은 작아도 펼치면 메모리를 많이 차지하는 그림은 받지 않는다."""
    buffer = BytesIO()
    Image.new("1", (8000, 8000)).save(buffer, format="PNG")
    assert len(buffer.getvalue()) < 1024 * 1024

    with pytest.raises(InvalidImage, match="너무 커요"):
        normalize_upload(buffer.getvalue(), 10 * 1024 * 1024)
