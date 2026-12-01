"""업로드 이미지 검사와 정리"""

from dataclasses import dataclass
from io import BytesIO

from PIL import Image, ImageOps, UnidentifiedImageError

ALLOWED_FORMATS = {"PNG": "image/png", "JPEG": "image/jpeg", "WEBP": "image/webp"}
MAX_SIDE = 2048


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
            probe.verify()
        image = Image.open(BytesIO(raw))
    except (UnidentifiedImageError, OSError) as exc:
        raise InvalidImage("이미지 파일을 읽을 수 없습니다.") from exc

    if image.format not in ALLOWED_FORMATS:
        raise InvalidImage("PNG, JPG, WEBP 이미지만 올릴 수 있습니다.")

    image = ImageOps.exif_transpose(image)
    if image.mode not in ("RGB", "RGBA"):
        image = image.convert("RGBA")
    image.thumbnail((MAX_SIDE, MAX_SIDE))

    buffer = BytesIO()
    image.save(buffer, format="PNG", optimize=True)
    return NormalizedImage(buffer.getvalue(), "image/png", image.width, image.height)
