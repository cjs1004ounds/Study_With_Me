from dataclasses import dataclass
from typing import Protocol


@dataclass
class LoopSet:
    """루프 생성 단계의 결과물"""

    study_mp4: bytes
    break_mp4: bytes
    poster_jpg: bytes
    icon_png: bytes
    # webm은 없어도 된다. 투명 영상처럼 mp4 하나로만 만드는 생성기가 있다.
    study_webm: bytes | None = None
    break_webm: bytes | None = None
    # 배경을 뺀 캐릭터 이미지(투명 PNG). 공부 화면에서 방 안에 직접 앉힐 때 쓴다.
    # 배경을 깔끔하게 뺄 수 없으면 None이고, 이때는 영상으로만 보여 준다.
    cutout_png: bytes | None = None
    # 컷아웃에 함께 저장할 정보. 임시 생성기는 화면에서 같은 캐릭터를 직접 그릴 수 있게 색을 넘긴다.
    cutout_meta: dict | None = None
    # 배경을 빼기 전의 원본 영상 ("study", "break"). 있으면 비공개로 남겨 둔다.
    raw_clips: dict[str, bytes] | None = None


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
