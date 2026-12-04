"""업로드 이미지 검사와 정리"""

from dataclasses import dataclass
from io import BytesIO

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps, UnidentifiedImageError

ALLOWED_FORMATS = {"PNG": "image/png", "JPEG": "image/jpeg", "WEBP": "image/webp"}
MAX_SIDE = 2048
# 파일은 작아도 펼치면 메모리를 아주 많이 차지하는 그림(압축 폭탄)을 막는다. 약 6000x6000까지 받는다.
MAX_PIXELS = 36_000_000


# 장면 그림으로 받는 가로세로 비율. 공부 화면이 가로 화면이라 가로로 긴 그림만 받는다.
MIN_SCENE_RATIO = 1.3
MAX_SCENE_RATIO = 2.4


def is_scene_shape(width: int, height: int) -> bool:
    """공부 화면에 그대로 쓸 수 있는 가로 그림인지 본다."""
    if height <= 0:
        return False
    return MIN_SCENE_RATIO <= width / height <= MAX_SCENE_RATIO


class InvalidImage(ValueError):
    pass


@dataclass
class NormalizedImage:
    data: bytes
    content_type: str
    width: int
    height: int


def normalize_upload(raw: bytes, max_bytes: int) -> NormalizedImage:
    """형식과 크기를 확인하고, 너무 큰 이미지는 줄여서 PNG로 저장한다.

    휴대폰 사진의 회전 정보와 위치 정보(EXIF)는 이 과정에서 정리된다.
    """
    if len(raw) > max_bytes:
        raise InvalidImage(f"이미지는 {max_bytes // (1024 * 1024)}MB 이하로 올려 주세요.")

    try:
        with Image.open(BytesIO(raw)) as probe:
            # 픽셀을 펼치기 전에 크기만 먼저 본다.
            if probe.width * probe.height > MAX_PIXELS:
                raise InvalidImage("이미지가 너무 커요. 가로세로 6000픽셀 이하로 줄여서 올려 주세요.")
            probe.verify()
        image = Image.open(BytesIO(raw))
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise InvalidImage("이미지 파일을 읽을 수 없어요.") from exc

    if image.format not in ALLOWED_FORMATS:
        raise InvalidImage("PNG, JPG, WEBP 이미지만 올릴 수 있어요.")

    image = ImageOps.exif_transpose(image)
    if image.mode not in ("RGB", "RGBA"):
        image = image.convert("RGBA")
    image.thumbnail((MAX_SIDE, MAX_SIDE))

    buffer = BytesIO()
    image.save(buffer, format="PNG", optimize=True)
    return NormalizedImage(buffer.getvalue(), "image/png", image.width, image.height)


def remove_plain_background(raw: bytes, tolerance: int = 30) -> bytes | None:
    """단색에 가까운 배경을 지운 투명 PNG를 돌려준다.

    가장자리에서부터 배경색과 비슷한 영역을 채워 나가는 방식이라, 배경이 복잡한 이미지는
    제대로 지울 수 없다. 그럴 때는 None을 돌려준다.
    """
    image = Image.open(BytesIO(raw)).convert("RGB")
    width, height = image.size
    marker = (255, 0, 255)
    filled = image.copy()
    step = max(1, min(width, height) // 24)
    seeds = [(x, 0) for x in range(0, width, step)] + [(x, height - 1) for x in range(0, width, step)]
    seeds += [(0, y) for y in range(0, height, step)] + [(width - 1, y) for y in range(0, height, step)]
    for seed in seeds:
        if filled.getpixel(seed) != marker:
            ImageDraw.floodfill(filled, seed, marker, thresh=tolerance)

    # 채워진 곳(배경)은 0, 나머지(캐릭터)는 255
    diff = ImageChops.difference(filled, Image.new("RGB", filled.size, marker)).convert("L")
    alpha = diff.point(lambda v: 255 if v > 0 else 0)
    removed = 1 - alpha.histogram()[255] / (width * height)
    if removed < 0.15 or removed > 0.95:
        return None

    # 가장자리를 살짝 부드럽게
    alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1))
    result = image.convert("RGBA")
    result.putalpha(alpha)
    bbox = alpha.point(lambda v: 255 if v > 8 else 0).getbbox()
    if bbox:
        result = result.crop(bbox)
    buffer = BytesIO()
    result.save(buffer, format="PNG", optimize=True)
    return buffer.getvalue()
