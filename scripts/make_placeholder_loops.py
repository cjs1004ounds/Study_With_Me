"""임시 캐릭터 루프 영상을 만드는 스크립트.

실제 생성 영상이 준비되기 전에 공부 화면을 개발하고 테스트하기 위한 용도입니다.
Pillow로 프레임을 그리고 ffmpeg로 webm, mp4를 만듭니다.

    python scripts/make_placeholder_loops.py --out frontend/public/placeholder
"""
from __future__ import annotations

import argparse
import math
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

# 장면은 960x540 좌표로 그리고, 출력할 때 SCALE배로 키운다.
WIDTH, HEIGHT = 960, 540
SCALE = 4 / 3  # 1280x720
SS = 2 * SCALE  # 계단 현상을 줄이기 위해 크게 그린 뒤 축소한다.
OUT_W, OUT_H = round(WIDTH * SCALE), round(HEIGHT * SCALE)
FPS = 24
SECONDS = 4


@dataclass(frozen=True)
class Palette:
    body: str = "#f5a04a"
    body_shade: str = "#e58a35"
    cheek: str = "#f27d6b"
    leaf: str = "#5f9e5a"
    ink: str = "#3b2f2a"


def s(v: float) -> int:
    return int(round(v * SS))


def ellipse(draw: ImageDraw.ImageDraw, cx: float, cy: float, rx: float, ry: float, fill, outline=None, width=0):
    draw.ellipse([s(cx - rx), s(cy - ry), s(cx + rx), s(cy + ry)], fill=fill, outline=outline, width=s(width))


def rotated_ellipse(cx: float, cy: float, rx: float, ry: float, angle: float, steps: int = 48):
    cos_a, sin_a = math.cos(angle), math.sin(angle)
    points = []
    for i in range(steps):
        t = 2 * math.pi * i / steps
        x, y = rx * math.cos(t), ry * math.sin(t)
        points.append((s(cx + x * cos_a - y * sin_a), s(cy + x * sin_a + y * cos_a)))
    return points


def smoothstep(edge0: float, edge1: float, x: float) -> float:
    x = min(max((x - edge0) / (edge1 - edge0), 0.0), 1.0)
    return x * x * (3 - 2 * x)


def make_background() -> Image.Image:
    img = Image.new("RGB", (s(WIDTH), s(HEIGHT)), "#e7d3bc")
    draw = ImageDraw.Draw(img)

    # 벽 그라데이션
    for y in range(s(HEIGHT)):
        k = y / s(HEIGHT)
        r = int(231 - 20 * k)
        g = int(211 - 22 * k)
        b = int(188 - 22 * k)
        draw.line([(0, y), (s(WIDTH), y)], fill=(r, g, b))

    # 창문
    draw.rounded_rectangle([s(70), s(60), s(330), s(270)], radius=s(10), fill="#2f3b5c", outline="#a27a56", width=s(10))
    draw.line([s(200), s(60), s(200), s(270)], fill="#a27a56", width=s(8))
    draw.line([s(70), s(165), s(330), s(165)], fill="#a27a56", width=s(8))
    for x, y in [(110, 95), (160, 130), (250, 90), (290, 140), (130, 210), (270, 220), (230, 190)]:
        ellipse(draw, x, y, 2, 2, "#f4e9c8")
    ellipse(draw, 280, 105, 16, 16, "#f6edd0")

    # 선반과 책
    draw.rectangle([s(600), s(120), s(860), s(132)], fill="#a27a56")
    book_x = 615
    for w, h, c in [(18, 60, "#c8553d"), (22, 70, "#6b9e78"), (16, 55, "#e0b04a"), (24, 66, "#5b7db1"), (18, 58, "#b5838d")]:
        draw.rectangle([s(book_x), s(120 - h), s(book_x + w), s(120)], fill=c)
        book_x += w + 4
    draw.rounded_rectangle([s(770), s(78), s(820), s(120)], radius=s(6), fill="#7aa874")

    # 스탠드 불빛
    glow = Image.new("L", img.size, 0)
    gdraw = ImageDraw.Draw(glow)
    gdraw.ellipse([s(560), s(140), s(980), s(520)], fill=120)
    glow = glow.filter(ImageFilter.GaussianBlur(s(60)))
    warm = Image.new("RGB", img.size, "#ffd89a")
    img = Image.composite(warm, img, glow)

    draw = ImageDraw.Draw(img)
    # 스탠드
    draw.line([s(845), s(400), s(800), s(250)], fill="#4d4038", width=s(8))
    draw.line([s(800), s(250), s(720), s(215)], fill="#4d4038", width=s(8))
    draw.polygon([(s(690), s(190)), (s(760), s(205)), (s(735), s(255)), (s(675), s(235))], fill="#3f6f55")
    ellipse(draw, 845, 402, 40, 10, "#4d4038")
    return img


def draw_desk(draw: ImageDraw.ImageDraw) -> None:
    draw.rectangle([0, s(392), s(WIDTH), s(HEIGHT)], fill="#a8744b")
    draw.rectangle([0, s(392), s(WIDTH), s(404)], fill="#c18a5c")


def draw_mug(draw: ImageDraw.ImageDraw, steam_phase: float | None) -> None:
    draw.rounded_rectangle([s(150), s(345), s(205), s(405)], radius=s(8), fill="#f4ede3")
    draw.arc([s(195), s(358), s(225), s(388)], start=-90, end=90, fill="#f4ede3", width=s(7))
    draw.rectangle([s(150), s(360), s(205), s(368)], fill="#6b9e78")
    if steam_phase is None:
        return
    for i, base_x in enumerate((165, 185)):
        points = []
        for k in range(12):
            y = 335 - k * 5
            x = base_x + 5 * math.sin(2 * math.pi * (steam_phase + k / 12 + i * 0.3))
            points.append((s(x), s(y)))
        draw.line(points, fill="#fbf6ee", width=s(3), joint="curve")


def draw_notebook(draw: ImageDraw.ImageDraw) -> None:
    draw.polygon([(s(370), s(418)), (s(590), s(418)), (s(610), s(500)), (s(350), s(500))], fill="#fdfaf4")
    draw.line([s(480), s(418), s(480), s(500)], fill="#e2d6c5", width=s(2))
    for i in range(5):
        y = 432 + i * 13
        draw.line([s(383 - i * 2), s(y), s(470), s(y)], fill="#d9e3ea", width=s(2))
        draw.line([s(490), s(y), s(578 + i * 2), s(y)], fill="#d9e3ea", width=s(2))
    for i, length in enumerate((60, 72, 45)):
        y = 432 + i * 13
        draw.line([s(392), s(y - 3), s(392 + length), s(y - 3)], fill="#8a7a6d", width=s(2))


def draw_character(img: Image.Image, t: float, mode: str, palette: Palette) -> None:
    draw = ImageDraw.Draw(img)
    breathe = math.sin(2 * math.pi * t)
    cx, cy = WIDTH / 2, 318 + 3 * breathe
    rx, ry = 120 * (1 + 0.012 * breathe), 112 * (1 - 0.012 * breathe)

    stretch = 0.0
    if mode == "break":
        stretch = smoothstep(0.05, 0.3, t) * (1 - smoothstep(0.62, 0.9, t))

    if mode == "break":
        # 기지개 켜는 팔은 몸 뒤에서 올라오도록 몸보다 먼저 그린다.
        for side in (-1, 1):
            shoulder_x, shoulder_y = cx + side * 96, cy - 10
            base_x, base_y = cx + side * 118, 400
            up_x, up_y = cx + side * 150, 180
            ax = base_x + (up_x - base_x) * stretch
            ay = base_y + (up_y - base_y) * stretch
            draw.line([s(shoulder_x), s(shoulder_y), s(ax), s(ay)], fill=palette.body_shade, width=s(30))
            ellipse(draw, ax, ay, 20, 18, palette.body_shade)

    # 몸통
    ellipse(draw, cx, cy + 6, rx, ry, palette.body_shade)
    ellipse(draw, cx, cy, rx, ry, palette.body)
    ellipse(draw, cx - 40, cy - 55, 30, 18, "#f8b872")

    # 꼭지와 잎
    draw.line([s(cx), s(cy - ry + 4), s(cx + 4), s(cy - ry - 16)], fill="#7a5a3a", width=s(6))
    leaf_angle = -0.5 + 0.08 * math.sin(2 * math.pi * t)
    draw.polygon(rotated_ellipse(cx + 28, cy - ry - 14, 26, 11, leaf_angle), fill=palette.leaf)

    # 얼굴
    eye_y = cy - 6
    happy = mode == "break" and stretch > 0.4
    blink = mode == "study" and 0.70 <= t <= 0.74
    for ex in (cx - 38, cx + 38):
        if happy:
            draw.arc([s(ex - 12), s(eye_y - 6), s(ex + 12), s(eye_y + 12)], start=200, end=340, fill=palette.ink, width=s(4))
        elif blink:
            draw.line([s(ex - 10), s(eye_y + 2), s(ex + 10), s(eye_y + 2)], fill=palette.ink, width=s(4))
        else:
            look = 4 if mode == "study" else 0
            ellipse(draw, ex, eye_y + look, 8, 10, palette.ink)
            ellipse(draw, ex + 3, eye_y + look - 4, 3, 3, "#ffffff")
    for chx in (cx - 62, cx + 62):
        ellipse(draw, chx, eye_y + 22, 15, 8, palette.cheek)
    mouth_y = eye_y + 22
    if happy:
        draw.chord([s(cx - 12), s(mouth_y - 6), s(cx + 12), s(mouth_y + 14)], start=0, end=180, fill="#c2523f")
    else:
        draw.arc([s(cx - 10), s(mouth_y - 6), s(cx + 10), s(mouth_y + 8)], start=20, end=160, fill=palette.ink, width=s(3))


def draw_writing_hands(draw: ImageDraw.ImageDraw, t: float, palette: Palette) -> None:
    """책상 위에서 필기하는 두 손. 한 루프 동안 연필이 네 번 오간다."""
    stroke = math.sin(2 * math.pi * 4 * t)
    hx = 520 + 26 * stroke
    hy = 430 + 4 * math.sin(2 * math.pi * 8 * t)
    ellipse(draw, 430, 425, 22, 16, palette.body_shade)
    ellipse(draw, hx, hy, 22, 16, palette.body_shade)
    draw.line([s(hx + 6), s(hy - 34), s(hx - 6), s(hy + 10)], fill="#e0b04a", width=s(7))
    draw.line([s(hx - 6), s(hy + 10), s(hx - 9), s(hy + 18)], fill="#3b2f2a", width=s(4))
    ellipse(draw, hx + 7, hy - 36, 4, 4, "#e89aa0")


def render_frame(background: Image.Image, t: float, mode: str, palette: Palette) -> Image.Image:
    img = background.copy()
    draw_character(img, t, mode, palette)
    draw = ImageDraw.Draw(img)
    draw_desk(draw)
    draw_notebook(draw)
    draw_mug(draw, t if mode == "break" else None)
    if mode == "study":
        draw_writing_hands(draw, t, palette)
    return img.resize((OUT_W, OUT_H), Image.LANCZOS)


def render_icon(background: Image.Image, palette: Palette) -> Image.Image:
    frame = render_frame(background, 0.25, "study", palette)
    box = tuple(round(v * SCALE) for v in (WIDTH // 2 - 140, 170, WIDTH // 2 + 140, 450))
    return frame.crop(box).resize((256, 256), Image.LANCZOS)


def encode(frames_dir: Path, out_base: Path) -> None:
    pattern = str(frames_dir / "%04d.png")
    common = ["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", pattern]
    subprocess.run(
        [*common, "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "36", "-pix_fmt", "yuv420p", "-an", f"{out_base}.webm"],
        check=True,
    )
    subprocess.run(
        [*common, "-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-pix_fmt", "yuv420p",
         "-movflags", "+faststart", "-an", f"{out_base}.mp4"],
        check=True,
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=Path("frontend/public/placeholder"))
    args = parser.parse_args()

    if shutil.which("ffmpeg") is None:
        raise SystemExit("ffmpeg가 필요합니다.")

    args.out.mkdir(parents=True, exist_ok=True)
    palette = Palette()
    background = make_background()
    total = FPS * SECONDS

    for mode in ("study", "break"):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_dir = Path(tmp)
            for i in range(total):
                render_frame(background, i / total, mode, palette).save(tmp_dir / f"{i:04d}.png")
            encode(tmp_dir, args.out / mode)
        print(f"{mode} loop done")

    render_icon(background, palette).save(args.out / "icon.png")
    render_frame(background, 0.25, "study", palette).save(args.out / "poster.jpg", quality=88)
    print(f"saved to {args.out}")


if __name__ == "__main__":
    main()
