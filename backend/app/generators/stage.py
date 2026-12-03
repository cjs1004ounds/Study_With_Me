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

# 책상 테두리 선을 찾는 범위 (책상선에서 위로, 아래로 몇 줄인지)와, 바로 위에 배경이 있는지 볼 높이
BORDER_ABOVE, BORDER_BELOW = 8, 4
BORDER_LOOK_UP = 6
# 책상선 아래로 높이의 이만큼 내려와야 손으로 본다
HAND_DEPTH = 0.006
# 책상선 아래에서 밝은 캐릭터 색으로부터 이만큼(픽셀)보다 먼 어두운 점은 지운다. 윤곽선 굵기보다 조금 크게 잡는다.
DARK_REACH = 3
# 책상선 아래에서 영상 넓이의 이만큼보다 작은 조각은 뗀다.
SPECK_SHARE = 0.00006

# 책상선 근처를 이 방식으로 정리한 영상이라는 표시. 화면은 이 표시가 있으면 따로 손보지 않는다.
SEAM_VERSION = 3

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

    rows = np.where(desk.mean(axis=1) > 0.25)[0]
    edge = int(rows[0]) if len(rows) else None

    # 책상 윗면의 검은 테두리 선은 초록 배경과 자홍 책상 사이에 있다. 바로 위가 배경인 어두운 점만 지운다.
    # 캐릭터 아래쪽의 선(소매, 손, 단추의 윤곽선)과 어두운 옷은 위가 캐릭터라서 남는다.
    # (예전에는 주변에 밝은 캐릭터 색이 없으면 지워서, 남색 소매 끝이 네모나게 파였다)
    if edge is not None:
        dark = (r + g + b) < 210
        background_above = _above(greenness > max(25.0, green_level * 0.5), BORDER_LOOK_UP)
        border = np.zeros_like(dark)
        top, bottom = max(edge - BORDER_ABOVE, 0), edge + BORDER_BELOW
        border[top:bottom] = (dark & background_above)[top:bottom]
        alpha = np.where(border, 0, alpha)

    # 가장자리에 묻은 초록빛과 자홍빛을 뺀다.
    g2 = np.minimum(g, np.maximum(r, b))
    spill = near_desk & (magentaness > 0)
    r2 = np.where(spill, np.minimum(r, g2 + 40), r)
    b2 = np.where(spill, np.minimum(b, g2 + 40), b)
    color = np.dstack([r2, g2, b2]).astype(np.uint8)

    return color, alpha, edge


def _above(mask: np.ndarray, rows: int) -> np.ndarray:
    """각 점에서 위로 rows줄 안(자기 자리 포함)에 mask가 하나라도 있으면 True"""
    return ndimage.maximum_filter1d(mask.astype(np.uint8), size=rows, axis=0, origin=rows // 2 - 1 + rows % 2) > 0


def hand_columns(alpha: np.ndarray, edge: int) -> np.ndarray:
    """책상선 아래로 깊이 내려온 덩어리(손과 연필)가 있는 열.

    몸과 머리카락은 책상에 가려서 책상선 아래로 거의 내려오지 않는다.
    소매 끝이나 단추처럼 얕게 걸친 것도 손으로 치지 않는다.
    열 하나씩이 아니라 덩어리로 보므로, 손의 양옆이 들쭉날쭉하게 잘리지 않는다.
    """
    height, width = alpha.shape
    deep = max(3, round(height * HAND_DEPTH))
    below = alpha[edge : edge + max(12, round(height * 0.08))] > 0.5
    labels, count = ndimage.label(below, _BALL)
    columns = np.zeros(width, dtype=bool)
    for index, box in enumerate(ndimage.find_objects(labels), start=1):
        if box is None:
            continue
        # 책상선에서 시작해서(몸에 붙어서) 깊이 내려온 것만 손이다. 책상 앞면에 떨어져 있는 선이나 그림자는 아니다.
        if box[0].start <= 1 and box[0].stop >= deep and box[1].stop - box[1].start >= max(4, round(width * 0.006)):
            part = labels[box] == index
            # 덩어리 안에서도 깊이 내려온 열만 손이다. 손 옆에 붙어서 얕게 걸친 소매 끝은 뺀다.
            reach = np.where(part.any(axis=0), part.shape[0] - np.argmax(part[::-1], axis=0), 0) + box[0].start
            columns[box[1]] |= reach >= max(2, min(deep, round(0.4 * box[0].stop)))
    return columns


def smooth_hand_columns(masks: np.ndarray, margin: int = 2, span: int = 2) -> np.ndarray:
    """장면마다 구한 손의 열을 가로로 조금 넓히고 앞뒤 장면과 합친 뒤, 경계를 부드럽게 넘긴다. (장면 수, 너비) 0~1

    장면마다 따로 정하면 경계가 흔들려서 지지직거린다. 영상은 처음과 끝이 이어지므로 앞뒤를 이어서 본다.
    """
    widened = ndimage.binary_dilation(masks, np.ones((1, 2 * margin + 1), dtype=bool))
    held = ndimage.maximum_filter1d(widened.astype(np.float32), size=2 * span + 1, axis=0, mode="wrap")
    soft = ndimage.uniform_filter1d(held, size=5, axis=1)
    return np.clip((soft - 0.2) / 0.6, 0.0, 1.0)


def finish_seam(
    color: np.ndarray, alpha: np.ndarray, edge: int, hands: np.ndarray, fill_notches: bool = False
) -> tuple[np.ndarray, np.ndarray]:
    """책상선 근처를 정리한다. 손이 아닌 곳은 책상선에서 반듯하게 끊고, 손(hands가 1인 열)만 그 아래까지 남긴다.

    fill_notches를 켜면 책상선 바로 위에서 몸이 파인 자리를 메운다. 예전 방식으로 배경을 뺀 영상을 고칠 때 쓴다.
    투명한 자리의 색은 이미 가까운 캐릭터 색으로 채워져 있으므로 투명도만 올린다.
    """
    alpha = alpha.copy()
    keep = hands.astype(np.float32)
    if fill_notches:
        height = alpha.shape[0]
        top = max(edge - max(6, round(height * 0.018)), 0)
        body = alpha[top] > 0.5
        for row in range(top + 1, edge):
            filled = np.where(body, np.maximum(alpha[row], 1.0 - keep), alpha[row])
            alpha[row] = filled
    alpha[edge:] *= keep[None, :]

    # 손 바깥쪽에 걸친 얕은 조각(소매 끝, 단추)은 공책 위의 점처럼 보이므로 뗀다.
    # 가장 깊이 내려온 손의 절반도 못 내려온 덩어리는 손이 아니다.
    # 가장 큰 손의 5분의 1도 안 되는 작은 덩어리는 두 손 사이(연필 끝)에 있을 때만 남긴다.
    below = alpha[edge:] > 0.2
    labels, count = ndimage.label(below, _BALL)
    if count:
        boxes = ndimage.find_objects(labels)
        sizes = ndimage.sum(below, labels, range(1, count + 1))
        deepest = max(box[0].stop for box in boxes)
        enough = max(max(3, round(alpha.shape[0] * HAND_DEPTH)), 0.5 * deepest)
        smallest = max(12, round(alpha.size * SPECK_SHARE))
        big = [box[1] for box, size in zip(boxes, sizes, strict=True) if size >= 0.2 * max(sizes)]
        left, right = min(part.start for part in big), max(part.stop for part in big)

        def is_hand(box: tuple[slice, slice], size: float) -> bool:
            if box[0].stop < enough or size < smallest:
                return False
            return size >= 0.2 * max(sizes) or (box[1].start >= left and box[1].stop <= right)

        drop = [
            index for index, (box, size) in enumerate(zip(boxes, sizes, strict=True), start=1) if not is_hand(box, size)
        ]
        if drop:
            alpha[edge:] = np.where(np.isin(labels, drop), 0, alpha[edge:])

    # 책상선 아래에 남은 어두운 덩어리(책상 테두리나 그림자 조각)를 뗀다.
    # 손의 윤곽선은 밝은 살색 바로 옆이라 남고, 그보다 멀리 떨어진 어두운 점만 지운다.
    below = color[edge:].astype(np.int16).sum(axis=2) < 210
    light = (alpha[edge:] > 0.5) & ~below
    far = ndimage.distance_transform_edt(~light) > DARK_REACH
    alpha[edge:] = np.where(below & far, 0, alpha[edge:])
    return color, alpha


def hand_reach(raw: bytes) -> float:
    """무대 그림에서 손이 책상선 아래로 얼마나 내려와 있는지 (그림 높이에 대한 비율).

    클수록 손이 책상 위에 깊이 올라와 있어서, 방에서 공책 위에 놓인다. 손을 찾지 못하면 0이다.
    """
    with Image.open(BytesIO(raw)) as image:
        frame = np.asarray(image.convert("RGB"))
    _, alpha, edge = key_frame(frame)
    if edge is None:
        return 0.0
    _clean_below(alpha, edge)
    height, width = alpha.shape
    below = alpha[edge : edge + round(height * 0.15)] > 0.5
    labels, _ = ndimage.label(below, _BALL)
    deepest = 0
    for box in ndimage.find_objects(labels):
        if box is not None and box[0].start <= 1 and box[1].stop - box[1].start >= max(4, round(width * 0.006)):
            deepest = max(deepest, box[0].stop)
    return deepest / height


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
    hands: list[np.ndarray] = []
    for frame in _frames(src, width, height):
        _, alpha, _ = key_frame(frame)
        _clean_below(alpha, edge)
        covered |= alpha > 0.15
        hands.append(hand_columns(alpha, edge))
        if first_alpha is None:
            first_alpha = alpha
    count = len(hands)
    steady_hands = smooth_hand_columns(np.array(hands))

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

    def finished_frames():
        for index, frame in enumerate(_frames(src, width, height)):
            color, alpha, _ = key_frame(frame)
            _clean_below(alpha, edge)
            color, alpha = finish_seam(color, alpha, edge, steady_hands[min(index, count - 1)])
            yield color[y0:y1, x0:x1], alpha[y0:y1, x0:x1]

    stacked, first_png = _write_stacked(finished_frames(), out.with_suffix(".mp4"), crop_w, crop_h, fps)

    return KeyedClip(
        stacked_mp4=stacked,
        first_png=first_png,
        width=crop_w,
        height=crop_h,
        edge=edge - y0,
        center_x=center_x - x0,
        offset_x=x0,
        fps=fps,
        frames=count,
    )


def _write_stacked(frames, out: Path, width: int, height: int, fps: float) -> tuple[bytes, bytes]:
    """(색, 투명도) 장면들을 위아래로 쌓은 mp4로 쓴다. (mp4, 첫 장면의 투명 PNG)를 돌려준다."""
    writer = subprocess.Popen(
        [
            "ffmpeg", "-v", "error", "-y",
            "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{width}x{height * 2}", "-r", f"{fps:.4f}", "-i", "-",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
            "-movflags", "+faststart", "-an", str(out),
        ],
        stdin=subprocess.PIPE,
    )  # fmt: skip
    first_png = b""
    try:
        for color, alpha in frames:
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
    if code != 0 or not out.exists() or not first_png:
        raise GenerationError("영상 변환에 실패했어요.")
    return out.read_bytes(), first_png


def refinish_clip(stacked_mp4: bytes, work: Path, edge: int) -> tuple[bytes, bytes]:
    """예전 방식으로 배경을 뺀 영상(색과 투명도를 쌓은 mp4)의 책상선 근처를 지금 방식으로 다시 정리한다.

    원본 영상이 없어도 되고 돈이 들지 않는다. 배경을 다시 빼지는 못하므로, 몸이 파인 자리는 메우는 것으로 대신한다.
    (mp4, 첫 장면의 투명 PNG)를 돌려준다.
    """
    src = work / "stacked-src.mp4"
    src.write_bytes(stacked_mp4)
    width, double_height, fps = _probe(src)
    height = double_height // 2

    def split(frame):
        color = np.ascontiguousarray(frame[:height])
        alpha = frame[height : height * 2, :, 0].astype(np.float32) / 255
        return color, alpha

    hands = [hand_columns(split(frame)[1], edge) for frame in _frames(src, width, double_height)]
    if not hands:
        raise GenerationError("영상을 읽지 못했어요.")
    steady = smooth_hand_columns(np.array(hands))

    def frames():
        for index, frame in enumerate(_frames(src, width, double_height)):
            color, alpha = split(frame)
            yield finish_seam(color, alpha, edge, steady[min(index, len(hands) - 1)], fill_notches=True)

    return _write_stacked(frames(), work / "stacked-out.mp4", width, height, fps)


def poster_from(first_png: bytes, background: tuple[int, int, int] = (236, 220, 198)) -> Image.Image:
    """목록에 보여 줄 그림. 투명한 첫 장면을 방 벽지 색 위에 올린다."""
    with Image.open(BytesIO(first_png)) as cutout:
        cutout = cutout.convert("RGBA")
        side = max(cutout.size)
        canvas = Image.new("RGBA", (side, side), (*background, 255))
        canvas.alpha_composite(cutout, ((side - cutout.width) // 2, side - cutout.height))
        return canvas.convert("RGB")
