from dataclasses import dataclass
from typing import Protocol


@dataclass
class LoopSet:
    """루프 생성 단계의 결과물"""

    study_webm: bytes
    study_mp4: bytes
    break_webm: bytes
    break_mp4: bytes
    poster_jpg: bytes
    icon_png: bytes


class Analyzer(Protocol):
    def analyze(self, images: list[bytes], name: str, personality: str) -> dict:
        """캐릭터 이미지와 설명을 보고 프로필(dict)을 만든다."""
        ...


class Generator(Protocol):
    def make_figures(self, profile: dict, sources: list[bytes], theme: str, count: int) -> list[bytes]:
        """책상 앞에 앉은 피규어 스타일 이미지 후보를 PNG로 만든다."""
        ...

    def make_loops(self, figure_png: bytes, profile: dict, theme: str) -> LoopSet:
        """고른 피규어 이미지로 공부, 휴식 루프 영상을 만든다."""
        ...


class GenerationError(RuntimeError):
    """사용자에게 그대로 보여 줄 수 있는 생성 실패"""
