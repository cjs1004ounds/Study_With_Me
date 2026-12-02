"""임시 캐릭터 장면 렌더러.

실제 AI 생성기 없이도 전체 흐름을 개발하고 시연할 수 있도록,
분석된 색과 방 테마를 반영한 간단한 2D 장면과 루프 영상을 만든다.
"""

from __future__ import annotations

import math
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

# 장면은 960x540 좌표계로 그린다.
BASE_W, BASE_H = 960, 540


@dataclass(frozen=True)
class Palette:
    body: str = "#f5a04a"
    body_shade: str = "#e58a35"
    highlight: str = "#f8b872"
    cheek: str = "#f27d6b"
    leaf: str = "#5f9e5a"
    ink: str = "#3b2f2a"

    @classmethod
    def from_primary(cls, primary: str, accent: str | None = None) -> Palette:
        r, g, b = _hex_to_rgb(primary)
        return cls(
            body=primary,
            body_shade=_rgb_to_hex(_mix((r, g, b), (40, 25, 15), 0.18)),
            highlight=_rgb_to_hex(_mix((r, g, b), (255, 255, 255), 0.3)),
            leaf=accent or "#5f9e5a",
        )


def _hex_to_rgb(value: str) -> tuple[int, int, int]:
    value = value.lstrip("#")
    if len(value) == 3:
        value = "".join(ch * 2 for ch in value)
    return int(value[0:2], 16), int(value[2:4], 16), int(value[4:6], 16)


def _rgb_to_hex(rgb: tuple[int, int, int]) -> str:
    return "#{:02x}{:02x}{:02x}".format(*rgb)


def _mix(a: tuple[int, int, int], b: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    return tuple(round(x + (y - x) * t) for x, y in zip(a, b, strict=True))  # type: ignore[return-value]


def smoothstep(edge0: float, edge1: float, x: float) -> float:
    x = min(max((x - edge0) / (edge1 - edge0), 0.0), 1.0)
    return x * x * (3 - 2 * x)


class Canvas:
    """960x540 좌표로 그리면 원하는 크기로 확대해서 그려 주는 도우미"""

    def __init__(self, scale: float) -> None:
        self.k = scale

    def s(self, v: float) -> int:
        return int(round(v * self.k))

    def ellipse(self, draw: ImageDraw.ImageDraw, cx, cy, rx, ry, fill) -> None:
        s = self.s
        draw.ellipse([s(cx - rx), s(cy - ry), s(cx + rx), s(cy + ry)], fill=fill)

    def rotated_ellipse(self, cx, cy, rx, ry, angle, steps=40):
        cos_a, sin_a = math.cos(angle), math.sin(angle)
        points = []
        for i in range(steps):
            t = 2 * math.pi * i / steps
            x, y = rx * math.cos(t), ry * math.sin(t)
            points.append((self.s(cx + x * cos_a - y * sin_a), self.s(cy + x * sin_a + y * cos_a)))
        return points


THEMES = ("my-room", "classroom", "cafe", "library")


def make_background(c: Canvas, theme: str) -> Image.Image:
    s = c.s
    walls = {
        "my-room": ((231, 211, 188), (211, 189, 166)),
        "classroom": ((222, 214, 190), (200, 190, 162)),
        "cafe": ((214, 186, 160), (186, 152, 124)),
        "library": ((206, 196, 176), (178, 165, 142)),
    }
    top, bottom = walls.get(theme, walls["my-room"])
    img = Image.new("RGB", (s(BASE_W), s(BASE_H)))
    draw = ImageDraw.Draw(img)
    for y in range(s(BASE_H)):
        t = y / s(BASE_H)
        draw.line([(0, y), (s(BASE_W), y)], fill=_mix(top, bottom, t))

    if theme == "classroom":
        draw.rounded_rectangle(
            [s(60), s(60), s(500), s(280)], radius=s(8), fill="#3d5a4a", outline="#8a6a48", width=s(10)
        )
        for i, length in enumerate((180, 240, 140)):
            draw.line([s(100), s(110 + i * 40), s(100 + length), s(110 + i * 40)], fill="#e8efe6", width=s(4))
        draw.rectangle([s(80), s(282), s(480), s(292)], fill="#8a6a48")
        draw.rounded_rectangle(
            [s(760), s(40), s(840), s(120)], radius=s(40), fill="#f4efe6", outline="#5a4a3a", width=s(4)
        )
        draw.line([s(800), s(80), s(800), s(55)], fill="#5a4a3a", width=s(4))
        draw.line([s(800), s(80), s(820), s(90)], fill="#5a4a3a", width=s(4))
    elif theme == "cafe":
        draw.rounded_rectangle(
            [s(70), s(50), s(330), s(250)], radius=s(10), fill="#3a2a22", outline="#6a4a36", width=s(8)
        )
        for i in range(4):
            draw.line([s(100), s(90 + i * 40), s(220 + (i % 2) * 60), s(90 + i * 40)], fill="#efe3d0", width=s(4))
        for x in (560, 680, 800):
            draw.line([s(x), 0, s(x), s(90)], fill="#3b2f2a", width=s(3))
            c.ellipse(draw, x, 100, 22, 16, "#f3d08a")
    elif theme == "library":
        for row in range(3):
            y = 80 + row * 95
            draw.rectangle([s(40), s(y + 70), s(920), s(y + 80)], fill="#8a6a48")
            x = 50
            index = 0
            while x < 900:
                width = 14 + (index * 7) % 12
                height = 50 + (index * 13) % 22
                color = ["#a8553d", "#5b7db1", "#6b9e78", "#e0b04a", "#8a6a9e", "#c27b5a"][index % 6]
                draw.rectangle([s(x), s(y + 70 - height), s(x + width), s(y + 70)], fill=color)
                x += width + 3
                index += 1
    else:
        draw.rounded_rectangle(
            [s(70), s(60), s(330), s(270)], radius=s(10), fill="#2f3b5c", outline="#a27a56", width=s(10)
        )
        draw.line([s(200), s(60), s(200), s(270)], fill="#a27a56", width=s(8))
        draw.line([s(70), s(165), s(330), s(165)], fill="#a27a56", width=s(8))
        for x, y in [(110, 95), (160, 130), (250, 90), (290, 140), (130, 210), (270, 220), (230, 190)]:
            c.ellipse(draw, x, y, 2, 2, "#f4e9c8")
        c.ellipse(draw, 280, 105, 16, 16, "#f6edd0")
        draw.rectangle([s(600), s(120), s(860), s(132)], fill="#a27a56")
        x = 615
        for w, h, color in [(18, 60, "#c8553d"), (22, 70, "#6b9e78"), (16, 55, "#e0b04a"), (24, 66, "#5b7db1")]:
            draw.rectangle([s(x), s(120 - h), s(x + w), s(120)], fill=color)
            x += w + 4

    # 스탠드 불빛
    glow = Image.new("L", img.size, 0)
    ImageDraw.Draw(glow).ellipse([s(560), s(140), s(980), s(520)], fill=110)
    glow = glow.filter(ImageFilter.GaussianBlur(max(1, s(60))))
    img = Image.composite(Image.new("RGB", img.size, "#ffd89a"), img, glow)

    draw = ImageDraw.Draw(img)
    draw.line([s(845), s(400), s(800), s(250)], fill="#4d4038", width=s(8))
    draw.line([s(800), s(250), s(720), s(215)], fill="#4d4038", width=s(8))
    draw.polygon([(s(690), s(190)), (s(760), s(205)), (s(735), s(255)), (s(675), s(235))], fill="#3f6f55")
    c.ellipse(draw, 845, 402, 40, 10, "#4d4038")
    return img


def _draw_desk(c: Canvas, draw: ImageDraw.ImageDraw, theme: str) -> None:
    s = c.s
    top, edge = {"cafe": ("#7a5238", "#946548"), "library": ("#8f6a48", "#a8805a")}.get(theme, ("#a8744b", "#c18a5c"))
    draw.rectangle([0, s(392), s(BASE_W), s(BASE_H)], fill=top)
    draw.rectangle([0, s(392), s(BASE_W), s(404)], fill=edge)


def _draw_notebook(c: Canvas, draw: ImageDraw.ImageDraw) -> None:
    s = c.s
    draw.polygon([(s(370), s(418)), (s(590), s(418)), (s(610), s(500)), (s(350), s(500))], fill="#fdfaf4")
    draw.line([s(480), s(418), s(480), s(500)], fill="#e2d6c5", width=s(2))
    for i in range(5):
        y = 432 + i * 13
        draw.line([s(383 - i * 2), s(y), s(470), s(y)], fill="#d9e3ea", width=s(2))
        draw.line([s(490), s(y), s(578 + i * 2), s(y)], fill="#d9e3ea", width=s(2))
    for i, length in enumerate((60, 72, 45)):
        y = 432 + i * 13
        draw.line([s(392), s(y - 3), s(392 + length), s(y - 3)], fill="#8a7a6d", width=s(2))


def _draw_mug(c: Canvas, draw: ImageDraw.ImageDraw, steam_phase: float | None) -> None:
    s = c.s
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
        draw.line(points, fill="#fbf6ee", width=max(1, s(3)), joint="curve")


def _draw_character(c: Canvas, img: Image.Image, t: float, mode: str, p: Palette) -> None:
    s = c.s
    draw = ImageDraw.Draw(img)
    breathe = math.sin(2 * math.pi * t)
    cx, cy = BASE_W / 2, 318 + 3 * breathe
    rx, ry = 120 * (1 + 0.012 * breathe), 112 * (1 - 0.012 * breathe)

    stretch = 0.0
    if mode == "break":
        stretch = smoothstep(0.05, 0.3, t) * (1 - smoothstep(0.62, 0.9, t))
        # 기지개 켜는 팔은 몸 뒤에서 올라오도록 몸보다 먼저 그린다.
        for side in (-1, 1):
            shoulder_x, shoulder_y = cx + side * 96, cy - 10
            base_x, base_y = cx + side * 118, 400
            up_x, up_y = cx + side * 150, 180
            ax = base_x + (up_x - base_x) * stretch
            ay = base_y + (up_y - base_y) * stretch
            draw.line([s(shoulder_x), s(shoulder_y), s(ax), s(ay)], fill=p.body_shade, width=s(30))
            c.ellipse(draw, ax, ay, 20, 18, p.body_shade)

    c.ellipse(draw, cx, cy + 6, rx, ry, p.body_shade)
    c.ellipse(draw, cx, cy, rx, ry, p.body)
    c.ellipse(draw, cx - 40, cy - 55, 30, 18, p.highlight)

    draw.line([s(cx), s(cy - ry + 4), s(cx + 4), s(cy - ry - 16)], fill="#7a5a3a", width=s(6))
    leaf_angle = -0.5 + 0.08 * math.sin(2 * math.pi * t)
    draw.polygon(c.rotated_ellipse(cx + 28, cy - ry - 14, 26, 11, leaf_angle), fill=p.leaf)

    eye_y = cy - 6
    happy = mode == "break" and stretch > 0.4
    blink = mode == "study" and 0.70 <= t <= 0.74
    for ex in (cx - 38, cx + 38):
        if happy:
            draw.arc([s(ex - 12), s(eye_y - 6), s(ex + 12), s(eye_y + 12)], start=200, end=340, fill=p.ink, width=s(4))
        elif blink:
            draw.line([s(ex - 10), s(eye_y + 2), s(ex + 10), s(eye_y + 2)], fill=p.ink, width=s(4))
        else:
            look = 4 if mode == "study" else 0
            c.ellipse(draw, ex, eye_y + look, 8, 10, p.ink)
            c.ellipse(draw, ex + 3, eye_y + look - 4, 3, 3, "#ffffff")
    for chx in (cx - 62, cx + 62):
        c.ellipse(draw, chx, eye_y + 22, 15, 8, p.cheek)
    mouth_y = eye_y + 22
    if happy:
        draw.chord([s(cx - 12), s(mouth_y - 6), s(cx + 12), s(mouth_y + 14)], start=0, end=180, fill="#c2523f")
    else:
        draw.arc([s(cx - 10), s(mouth_y - 6), s(cx + 10), s(mouth_y + 8)], start=20, end=160, fill=p.ink, width=s(3))


def _draw_writing_hands(c: Canvas, draw: ImageDraw.ImageDraw, t: float, p: Palette) -> None:
    """책상 위에서 필기하는 두 손. 한 루프 동안 연필이 네 번 오간다."""
    s = c.s
    hx = 520 + 26 * math.sin(2 * math.pi * 4 * t)
    hy = 430 + 4 * math.sin(2 * math.pi * 8 * t)
    c.ellipse(draw, 430, 425, 22, 16, p.body_shade)
    c.ellipse(draw, hx, hy, 22, 16, p.body_shade)
    draw.line([s(hx + 6), s(hy - 34), s(hx - 6), s(hy + 10)], fill="#e0b04a", width=s(7))
    draw.line([s(hx - 6), s(hy + 10), s(hx - 9), s(hy + 18)], fill="#3b2f2a", width=s(4))
    c.ellipse(draw, hx + 7, hy - 36, 4, 4, "#e89aa0")


@dataclass
class SceneRenderer:
    width: int = 1280
    palette: Palette = Palette()
    theme: str = "my-room"

    def __post_init__(self) -> None:
        self.height = round(self.width * BASE_H / BASE_W)
        # 계단 현상을 줄이기 위해 두 배로 그린 뒤 줄인다.
        self.canvas = Canvas(scale=2 * self.width / BASE_W)
        self.background = make_background(self.canvas, self.theme)

    def frame(self, t: float, mode: str) -> Image.Image:
        c = self.canvas
        img = self.background.copy()
        _draw_character(c, img, t, mode, self.palette)
        draw = ImageDraw.Draw(img)
        _draw_desk(c, draw, self.theme)
        _draw_notebook(c, draw)
        _draw_mug(c, draw, t if mode == "break" else None)
        if mode == "study":
            _draw_writing_hands(c, draw, t, self.palette)
        return img.resize((self.width, self.height), Image.LANCZOS)

    def poster(self) -> Image.Image:
        return self.frame(0.25, "study")

    def cutout(self) -> Image.Image:
        """배경 없이 캐릭터만 그린 투명 이미지"""
        c = Canvas(scale=3)
        img = Image.new("RGBA", (c.s(BASE_W), c.s(BASE_H)), (0, 0, 0, 0))
        _draw_character(c, img, 0.0, "idle", self.palette)
        box = img.getbbox()
        return img.crop(box) if box else img

    def icon(self, size: int = 256) -> Image.Image:
        frame = self.poster()
        k = self.width / BASE_W
        box = tuple(round(v * k) for v in (BASE_W / 2 - 140, 170, BASE_W / 2 + 140, 450))
        return frame.crop(box).resize((size, size), Image.LANCZOS)


def to_bytes(image: Image.Image, fmt: str = "PNG", **kwargs) -> bytes:
    buffer = BytesIO()
    image.convert("RGB").save(buffer, format=fmt, **kwargs)
    return buffer.getvalue()


def png_rgba(image: Image.Image) -> bytes:
    """투명도를 살려서 PNG로 저장한다."""
    buffer = BytesIO()
    image.save(buffer, format="PNG", optimize=True)
    return buffer.getvalue()


def ffmpeg_available() -> bool:
    return shutil.which("ffmpeg") is not None


def encode_frames(frames_dir: Path, fps: int, out_base: Path) -> tuple[Path, Path]:
    """PNG 프레임을 webm(VP9)과 mp4(H.264)로 묶는다."""
    pattern = str(frames_dir / "%04d.png")
    common = ["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(fps), "-i", pattern]
    webm, mp4 = out_base.with_suffix(".webm"), out_base.with_suffix(".mp4")
    subprocess.run(
        [*common, "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "36", "-pix_fmt", "yuv420p", "-an", str(webm)],
        check=True,
    )
    subprocess.run(
        [
            *common,
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "26",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            "-an",
            str(mp4),
        ],
        check=True,
    )
    return webm, mp4


def render_loop(renderer: SceneRenderer, mode: str, fps: int, seconds: float, out_base: Path) -> tuple[Path, Path]:
    total = max(2, round(fps * seconds))
    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        for i in range(total):
            renderer.frame(i / total, mode).save(tmp_dir / f"{i:04d}.png")
        return encode_frames(tmp_dir, fps, out_base)
