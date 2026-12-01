"""외부 AI 없이 전체 흐름을 시험하기 위한 생성기.

실제 캐릭터를 그리지는 않고, 분석된 색과 방 테마를 반영한 임시 캐릭터 장면을 만든다.
"""

import tempfile
import time
from pathlib import Path

from .base import GenerationError, LoopSet
from .media import jpeg
from .scene import Palette, SceneRenderer, ffmpeg_available, render_loop, to_bytes


class FakeGenerator:
    def __init__(self, delay_sec: float = 2.0, width: int = 1280, fps: int = 24, seconds: float = 4) -> None:
        self.delay_sec = delay_sec
        self.width = width
        self.fps = fps
        self.seconds = seconds

    def _palette(self, profile: dict, variant: int = 0) -> Palette:
        palette = profile.get("palette", {})
        candidates = [palette.get("primary"), palette.get("secondary"), "#f5a04a"]
        primary = candidates[variant % len(candidates)] or "#f5a04a"
        return Palette.from_primary(primary, palette.get("accent"))

    def make_figures(self, profile: dict, sources: list[bytes], theme: str, count: int) -> list[bytes]:
        time.sleep(self.delay_sec)
        figures = []
        for variant in range(count):
            renderer = SceneRenderer(width=self.width, palette=self._palette(profile, variant), theme=theme)
            figures.append(to_bytes(renderer.poster()))
        return figures

    def make_loops(self, figure_png: bytes, profile: dict, theme: str) -> LoopSet:
        if not ffmpeg_available():
            raise GenerationError("서버에 ffmpeg가 설치되어 있지 않습니다.")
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
            )
