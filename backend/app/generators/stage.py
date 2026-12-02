"""무대 그림과 투명 영상.

무대 그림은 캐릭터가 자홍색 책상 뒤에 앉아 있고 배경이 초록색인 그림이다.
이 그림으로 만든 영상에서 초록 배경과 자홍 책상을 빼면 캐릭터만 남는다.
공부 화면은 그 캐릭터를 직접 그린 방의 책상 뒤에 앉힌다.

브라우저마다 투명 영상 형식이 달라서, 색은 위쪽 절반에, 투명도는 아래쪽 절반에 쌓은
보통 mp4로 저장한다. 화면에서 두 절반을 합쳐서 그린다.
"""

import json
import logging
import subprocess
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

from .base import GenerationError

logger = logging.getLogger(__name__)

STAGE_SIZE = (1280, 704)
GREEN = (0, 255, 0)
MAGENTA = (255, 0, 255)
# 책상이 그림 아래쪽에서 차지하는 높이. 낮을수록 캐릭터를 크게 그릴 자리가 생긴다.
# 캐릭터가 작게 그려지면 방에 앉힐 때 많이 늘려야 해서 흐려진다.
DESK_SHARE = 0.16

# 초록(또는 자홍)이 다른 색보다 얼마나 강한지로 배경을 가린다.
# 그림마다 칠해진 색이 조금씩 달라서, 실제 배경의 세기를 재고 그 비율로 기준을 잡는다.
# LO보다 약하면 캐릭터, HI보다 강하면 완전히 배경이고 그 사이는 가장자리다.
GREEN_SEED = 70
GREEN_LO, GREEN_HI = 0.28, 0.72
MAGENTA_SEED = 45
MAGENTA_LO, MAGENTA_HI = 0.09, 0.3

_BALL = ndimage.generate_binary_structure(2, 2)
_yy, _xx = np.mgrid[-3:4, -3:4]
_DISK = (_yy**2 + _xx**2) <= 10


@dataclass
class KeyedClip:
    """배경을 뺀 영상 하나"""

    stacked_mp4: bytes
    # 첫 장면 (투명 PNG). 움직이지 않는 미리보기에 쓴다.
    first_png: bytes
    # 화면에서 자리를 잡는 데 필요한 값 (모두 잘라 낸 영상 기준 픽셀)
    width: int
    height: int
    # 책상 뒤쪽 선의 높이. 이 선을 방의 책상 선에 맞춘다.
    edge: int
    # 캐릭터 가운데의 가로 위치
    center_x: float
    # 잘라 낸 영상의 왼쪽 끝이 원본 영상에서 있던 자리. 다른 영상과 가운데를 맞출 때 쓴다.
    offset_x: int
    fps: float
    frames: int


def stage_template() -> bytes:
    """그림 모델에게 건네는 빈 무대. 이 위에 캐릭터를 그려 달라고 한다."""
    width, height = STAGE_SIZE
    image = Image.new("RGB", STAGE_SIZE, GREEN)
    desk_top = round(height * (1 - DESK_SHARE))
    ImageDraw.Draw(image).rectangle([0, desk_top, width, height], fill=MAGENTA)
    buffer = BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def _shares(rgb: np.ndarray) -> tuple[float, float]:
    r, g, b = (rgb[..., i].astype(np.int16) for i in range(3))
    green = (g - np.maximum(r, b)) > 100
    magenta = (np.minimum(r, b) - g) > 80
    return float(green.mean()), float(magenta.mean())


def is_stage_picture(raw: bytes) -> bool:
    """초록 배경과 자홍 책상을 갖춘 가로 그림인지 본다."""
    try:
        with Image.open(BytesIO(raw)) as image:
            if image.width < image.height:
                return False
            small = image.convert("RGB").resize((320, 176))
    except OSError:
        return False
    green, magenta = _shares(np.asarray(small))
    return green > 0.3 and magenta > 0.05


def fit_stage(raw: bytes) -> bytes:
    """무대 그림을 정해 둔 크기로 맞춘다. 비율이 다르면 남는 곳을 초록으로 채운다."""
    with Image.open(BytesIO(raw)) as image:
        image = image.convert("RGB")
        width, height = STAGE_SIZE
        scale = min(width / image.width, height / image.height)
        size = (max(2, round(image.width * scale)), max(2, round(image.height * scale)))
        resized = image.resize(size, Image.LANCZOS)
        # 책상은 바닥에 붙어 있어야 하므로 아래쪽에 맞춘다.
        canvas = Image.new("RGB", STAGE_SIZE, tuple(int(v) for v in np.asarray(resized)[2, 2]))
        canvas.paste(resized, ((width - size[0]) // 2, height - size[1]))
    buffer = BytesIO()
    canvas.save(buffer, format="PNG")
    return buffer.getvalue()


def _ramp(value: np.ndarray, lo: float, hi: float) -> np.ndarray:
    return np.clip((hi - value) / (hi - lo), 0, 1)


def key_frame(frame: np.ndarray) -> tuple[np.ndarray, np.ndarray, int | None]:
    """한 장면에서 배경과 책상을 뺀다. (색, 투명도 0~1, 책상 뒤쪽 선의 줄 번호)를 돌려준다."""
    height, width = frame.shape[:2]
    fr = frame.astype(np.int16)
    r, g, b = fr[..., 0], fr[..., 1], fr[..., 2]
    greenness = g - np.maximum(r, b)
    magentaness = np.minimum(r, b) - g

    # 책상은 자홍색이 넓게 이어진 덩어리만 친다. 리본이나 볼의 분홍은 건드리지 않는다.
    labels, count = ndimage.label(magentaness > MAGENTA_SEED)
    desk = np.zeros_like(labels, dtype=bool)
    if count:
        sizes = ndimage.sum(np.ones_like(labels), labels, range(1, count + 1))
        big = [index + 1 for index, size in enumerate(sizes) if size > 0.01 * width * height]
        desk = np.isin(labels, big)

    # 이 그림에서 배경과 책상이 실제로 얼마나 진한지
    background = greenness[greenness > GREEN_SEED]
    green_level = float(np.median(background)) if background.size else 200.0
    desk_level = float(np.median(magentaness[desk])) if desk.any() else 200.0

    near_desk = ndimage.binary_dilation(desk, _BALL, iterations=4)
    alpha = _ramp(greenness, max(25.0, green_level * GREEN_LO), max(60.0, green_level * GREEN_HI))
    desk_alpha = _ramp(magentaness, max(10.0, desk_level * MAGENTA_LO), max(30.0, desk_level * MAGENTA_HI))
    alpha = np.where(near_desk, np.minimum(alpha, desk_alpha), alpha)

    # 책상에 그려진 검은 테두리 선: 어두운데 주변에 캐릭터 색이 없으면 지운다. 손의 테두리는 살색 옆이라 남는다.
    dark = (r + g + b) < 210
    colored = (alpha > 0.5) & ~dark
    beside_character = ndimage.binary_dilation(colored, _BALL, iterations=3)
    around_desk = ndimage.binary_dilation(desk, _BALL, iterations=7)
    alpha = np.where(dark & around_desk & ~beside_character, 0, alpha)

    # 가장자리에 묻은 초록빛과 자홍빛을 뺀다.
    g2 = np.minimum(g, np.maximum(r, b))
    spill = near_desk & (magentaness > 0)
    r2 = np.where(spill, np.minimum(r, g2 + 40), r)
    b2 = np.where(spill, np.minimum(b, g2 + 40), b)
    color = np.dstack([r2, g2, b2]).astype(np.uint8)

    rows = np.where(desk.mean(axis=1) > 0.25)[0]
    return color, alpha, (int(rows[0]) if len(rows) else None)


def check_stage_picture(raw: bytes) -> None:
    """영상을 만들기 전에 그림에서 배경과 책상이 제대로 빠지는지 본다. 돈을 쓴 뒤에 실패하지 않게 한다."""
    with Image.open(BytesIO(raw)) as image:
        frame = np.asarray(image.convert("RGB"))
    _, alpha, edge = key_frame(frame)
    if edge is None:
        raise GenerationError("그림에서 책상을 찾지 못했어요. 초록 배경과 자홍 책상이 있는 그림인지 확인해 주세요.")
    share = float((alpha[:edge] > 0.5).mean())
    if not 0.02 < share < 0.85:
        raise GenerationError("배경을 깔끔하게 뺄 수 없는 그림이에요. 캐릭터에 초록색이나 자홍색이 많으면 잘 안 돼요.")


def _clean_below(alpha: np.ndarray, edge: int) -> None:
    """책상선 아래에는 손과 소매처럼 덩어리진 것만 남긴다. 책상 테두리의 가는 선과 밝은 띠가 여기서 걸러진다."""
    top = max(edge - 8, 0)
    solid = alpha[top:] > 0.35
    chunky = ndimage.binary_opening(solid, _DISK)
    keep = ndimage.binary_dilation(chunky, _BALL, iterations=2) & solid
    alpha[top:] = np.where(keep, alpha[top:], 0)
    # 책상선보다 한참 아래에 남은 것은 캐릭터가 아니다.
    alpha[edge + 60 :] = 0


def _fill_transparent(color: np.ndarray, alpha: np.ndarray) -> np.ndarray:
    """투명한 곳을 가장 가까운 캐릭터 색으로 채운다. 압축할 때 가장자리에 엉뚱한 색이 번지지 않게 한다."""
    opaque = alpha > 0.5
    if not opaque.any():
        return color
    indices = ndimage.distance_transform_edt(~opaque, return_distances=False, return_indices=True)
    return color[indices[0], indices[1]]


def _probe(path: Path) -> tuple[int, int, float]:
    try:
        result = subprocess.run(
            ["ffprobe", "-v", "error", "-select_streams", "v:0",
             "-show_entries", "stream=width,height,r_frame_rate", "-of", "json", str(path)],
            capture_output=True, text=True, check=True,
        )  # fmt: skip
        stream = json.loads(result.stdout)["streams"][0]
        top, _, bottom = stream["r_frame_rate"].partition("/")
        return int(stream["width"]), int(stream["height"]), float(top) / float(bottom or 1)
    except FileNotFoundError as exc:
        raise GenerationError("서버에 ffmpeg가 설치되어 있지 않아요.") from exc
    except (subprocess.CalledProcessError, KeyError, IndexError, ValueError) as exc:
        raise GenerationError("받은 영상을 읽지 못했어요.") from exc


def _frames(path: Path, width: int, height: int):
    """영상을 한 장면씩 읽는다. 한꺼번에 올리면 메모리가 모자라다."""
    reader = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-i", str(path), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
        stdout=subprocess.PIPE,
        # 앞쪽만 읽고 그만둘 때 나오는 끊김 경고는 볼 필요가 없다.
        stderr=subprocess.DEVNULL,
    )
    size = width * height * 3
    try:
        while True:
            chunk = reader.stdout.read(size)
            if len(chunk) < size:
                break
            yield np.frombuffer(chunk, dtype=np.uint8).reshape(height, width, 3)
    finally:
        reader.stdout.close()
        reader.wait()


def key_clip(src: Path, out: Path, center_x: float | None = None) -> KeyedClip:
    """초록 배경과 자홍 책상을 뺀 영상을 만든다.

    center_x를 주면 그 가로 위치(원본 영상 기준)를 캐릭터 가운데로 쓴다.
    공부 영상과 휴식 영상이 같은 자리에 앉도록 공부 영상에서 구한 값을 넘긴다.
    """
    width, height, fps = _probe(src)

    # 책상은 움직이지 않으므로 앞쪽 몇 장면만 보고 책상선을 정한다.
    edges: list[int] = []
    for index, frame in enumerate(_frames(src, width, height)):
        _, _, edge = key_frame(frame)
        if edge is not None:
            edges.append(edge)
        if index >= 5:
            break
    if not edges:
        raise GenerationError("그림에서 책상을 찾지 못했어요. 초록 배경과 자홍 책상이 있는 그림인지 확인해 주세요.")
    edge = int(np.median(edges))

    covered = np.zeros((height, width), dtype=bool)
    first_alpha = None
    count = 0
    for frame in _frames(src, width, height):
        _, alpha, _ = key_frame(frame)
        _clean_below(alpha, edge)
        covered |= alpha > 0.15
        if first_alpha is None:
            first_alpha = alpha
        count += 1

    share = float(covered[:edge].mean()) if edge else 0.0
    if not 0.02 < share < 0.85:
        logger.warning("stage keying looks wrong: character covers %.3f of the frame above the desk", share)
        raise GenerationError("배경을 깔끔하게 빼지 못했어요. 캐릭터에 초록색이나 자홍색이 많으면 잘 안 될 수 있어요.")

    ys, xs = np.where(covered)
    pad = 8
    x0, x1 = max(int(xs.min()) - pad, 0), min(int(xs.max()) + pad, width)
    y0, y1 = max(int(ys.min()) - pad, 0), min(int(ys.max()) + pad, height)
    x1 -= (x1 - x0) % 2
    y1 -= (y1 - y0) % 2
    crop_w, crop_h = x1 - x0, y1 - y0

    if center_x is None:
        # 책상 위로 보이는 몸의 가로 가운데
        columns = np.where((first_alpha[:edge] > 0.5).any(axis=0))[0]
        center_x = float(columns.min() + columns.max()) / 2 if len(columns) else width / 2

    stacked = out.with_suffix(".mp4")
    writer = subprocess.Popen(
        [
            "ffmpeg", "-v", "error", "-y",
            "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{crop_w}x{crop_h * 2}", "-r", f"{fps:.4f}", "-i", "-",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
            "-movflags", "+faststart", "-an", str(stacked),
        ],
        stdin=subprocess.PIPE,
    )  # fmt: skip
    first_png = b""
    try:
        for frame in _frames(src, width, height):
            color, alpha, _ = key_frame(frame)
            _clean_below(alpha, edge)
            color, alpha = color[y0:y1, x0:x1], alpha[y0:y1, x0:x1]
            if not first_png:
                rgba = np.dstack([color, (alpha * 255).round().astype(np.uint8)])
                buffer = BytesIO()
                Image.fromarray(rgba, "RGBA").save(buffer, format="PNG", optimize=True)
                first_png = buffer.getvalue()
            matte = (alpha * 255).round().astype(np.uint8)
            both = np.concatenate([_fill_transparent(color, alpha), np.dstack([matte] * 3)], axis=0)
            writer.stdin.write(both.tobytes())
    finally:
        writer.stdin.close()
        code = writer.wait()
    if code != 0 or not stacked.exists():
        raise GenerationError("영상 변환에 실패했어요.")

    return KeyedClip(
        stacked_mp4=stacked.read_bytes(),
        first_png=first_png,
        width=crop_w,
        height=crop_h,
        edge=edge - y0,
        center_x=center_x - x0,
        offset_x=x0,
        fps=fps,
        frames=count,
    )


def poster_from(first_png: bytes, background: tuple[int, int, int] = (236, 220, 198)) -> Image.Image:
    """목록에 보여 줄 그림. 투명한 첫 장면을 방 벽지 색 위에 올린다."""
    with Image.open(BytesIO(first_png)) as cutout:
        cutout = cutout.convert("RGBA")
        side = max(cutout.size)
        canvas = Image.new("RGBA", (side, side), (*background, 255))
        canvas.alpha_composite(cutout, ((side - cutout.width) // 2, side - cutout.height))
        return canvas.convert("RGB")
