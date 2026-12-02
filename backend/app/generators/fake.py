"""외부 AI 없이 전체 흐름을 시험하기 위한 생성기.

실제 캐릭터를 그리지는 않고, 분석된 색과 방 테마를 반영한 임시 캐릭터 장면을 만든다.
"""

import tempfile
import time
from dataclasses import asdict
from pathlib import Path

from .base import GenerationError, LoopSet
from .media import jpeg
from .scene import Palette, SceneRenderer, ffmpeg_available, png_rgba, render_loop, to_bytes


def _blend(color: str, target: str, t: float) -> str:
    a = [int(color.lstrip("#")[i : i + 2], 16) for i in (0, 2, 4)]
    b = [int(target.lstrip("#")[i : i + 2], 16) for i in (0, 2, 4)]
    return "#" + "".join(f"{round(x + (y - x) * t):02x}" for x, y in zip(a, b, strict=True))


class FakeGenerator:
    def __init__(self, delay_sec: float = 2.0, width: int = 1280, fps: int = 24, seconds: float = 4) -> None:
        self.delay_sec = delay_sec
        self.width = width
        self.fps = fps
        self.seconds = seconds

    def _palette(self, profile: dict, variant: int = 0) -> Palette:
        """후보마다 주요 색을 조금씩 바꿔서 서로 다른 느낌을 준다."""
        palette = profile.get("palette", {})
        primary = palette.get("primary") or "#f5a04a"
        accent = palette.get("accent")
        shifts = [None, "#ffffff", accent or "#ffd89a"]
        target = shifts[variant % len(shifts)]
        if target:
            primary = _blend(primary, target, 0.28)
        return Palette.from_primary(primary, accent)

    def make_figures(self, profile: dict, sources: list[bytes], theme: str, count: int) -> list[bytes]:
        time.sleep(self.delay_sec)
        figures = []
        for variant in range(count):
            renderer = SceneRenderer(width=self.width, palette=self._palette(profile, variant), theme=theme)
            figures.append(to_bytes(renderer.poster()))
        return figures

    def make_loops(self, figure_png: bytes, profile: dict, theme: str) -> LoopSet:
        if not ffmpeg_available():
            raise GenerationError("서버에 ffmpeg가 설치되어 있지 않아요.")
        time.sleep(self.delay_sec)

        variant = int(profile.get("_figure_variant", 0))
        renderer = SceneRenderer(width=self.width, palette=self._palette(profile, variant), theme=theme)
        with tempfile.TemporaryDirectory() as tmp:
            tmp_dir = Path(tmp)
            study_webm, study_mp4 = render_loop(renderer, "study", self.fps, self.seconds, tmp_dir / "study")
            break_webm, break_mp4 = render_loop(renderer, "break", self.fps, self.seconds, tmp_dir / "break")
            poster = renderer.poster()
            return LoopSet(
                study_webm=study_webm.read_bytes(),
                study_mp4=study_mp4.read_bytes(),
                break_webm=break_webm.read_bytes(),
                break_mp4=break_mp4.read_bytes(),
                poster_jpg=jpeg(poster),
                icon_png=to_bytes(renderer.icon()),
                cutout_png=png_rgba(renderer.cutout()),
                cutout_meta={"style": "blob", "palette": asdict(renderer.palette)},
            )
