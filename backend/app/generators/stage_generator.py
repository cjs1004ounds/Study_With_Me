"""캐릭터만 움직이는 방식의 생성기.

1. 올린 캐릭터 그림을 보고 책상에 앉은 무대 그림을 그린다. (초록 배경, 자홍 책상)
   직접 만든 무대 그림을 올렸으면 그리지 않고 그대로 쓴다.
2. 무대 그림을 외부 API로 움직이는 영상으로 만든다.
3. 영상에서 배경과 책상을 빼서, 공부방의 책상 뒤에 앉힐 수 있는 투명 영상으로 만든다.
"""

import logging
import tempfile
from io import BytesIO
from pathlib import Path
from typing import Protocol

from PIL import Image

from .base import GenerationError, LoopSet
from .fal import FalClient, _data_uri
from .media import jpeg
from .stage import (
    SEAM_VERSION,
    KeyedClip,
    check_stage_picture,
    fit_stage,
    is_stage_picture,
    key_clip,
    poster_from,
    stage_template,
)

logger = logging.getLogger(__name__)

_KEEP = (
    "The desk stays a perfectly flat solid magenta and the background stays a perfectly flat solid green, "
    "with no shadows and no changes. No notebook, no paper and no new objects appear. "
    "The face, hairstyle and outfit stay exactly the same. Static camera, no zoom. "
    "The video ends in the same pose as the first frame so it can loop seamlessly."
)

MOTIONS = {
    "study": (
        "The character moves the pencil in small strokes as if writing, blinks naturally and breathes gently. "
        "Both hands stay on the desk. " + _KEEP
    ),
    "break": (
        "The character takes a short break: stretches both arms up with a small relaxed smile, takes a slow breath, "
        "then lowers the arms and puts both hands back on the desk in the starting pose. " + _KEEP
    ),
}


class Painter(Protocol):
    def paint(self, template: bytes, sources: list[bytes]) -> bytes: ...


def _icon(first_png: bytes, size: int = 256) -> bytes:
    """얼굴이 있는 위쪽을 정사각형으로 잘라 타이머 아이콘을 만든다."""
    with Image.open(BytesIO(first_png)) as cutout:
        cutout = cutout.convert("RGBA")
        side = min(cutout.width, int(cutout.height * 0.8))
        left = (cutout.width - side) // 2
        face = cutout.crop((left, 0, left + side, side))
        canvas = Image.new("RGBA", face.size, (236, 220, 198, 255))
        canvas.alpha_composite(face)
        buffer = BytesIO()
        canvas.convert("RGB").resize((size, size), Image.LANCZOS).save(buffer, format="PNG")
        return buffer.getvalue()


def _meta(clip: KeyedClip) -> dict:
    return {
        "width": clip.width,
        "height": clip.height,
        "edge": clip.edge,
        "center_x": round(clip.center_x, 1),
        "fps": round(clip.fps, 3),
        "frames": clip.frames,
        # 책상선 근처를 정리해 둔 영상이라는 표시. 화면은 이 표시가 없을 때만 따로 손본다.
        "seam": SEAM_VERSION,
    }


class StageGenerator:
    def __init__(
        self,
        client: FalClient,
        model: str,
        painter: Painter | None = None,
        resolution: str = "768P",
        duration: float = 5,
        poll_sec: float = 3.0,
    ) -> None:
        self.client = client
        self.model = model
        self.painter = painter
        self.resolution = resolution
        self.duration = duration
        self.poll_sec = poll_sec

    def make_figures(self, profile: dict, sources: list[bytes], theme: str, count: int) -> list[bytes]:
        if not sources:
            raise GenerationError("캐릭터 그림이 없어요.")
        # 초록 배경과 자홍 책상으로 직접 만든 그림을 올렸으면 그대로 쓴다.
        if is_stage_picture(sources[0]):
            return [fit_stage(sources[0])]
        if self.painter is None:
            raise GenerationError(
                "그림을 그리는 모델이 연결돼 있지 않아요. 초록 배경에 자홍 책상으로 직접 만든 그림을 올려 주세요."
            )

        template = stage_template()
        figures = []
        for _ in range(max(1, count)):
            drawn = self.painter.paint(template, sources)
            if not is_stage_picture(drawn):
                logger.warning("painter returned a picture without the green background and magenta desk")
                raise GenerationError("그림이 정해 둔 모양으로 나오지 않았어요. 다시 그려 주세요.")
            figures.append(fit_stage(drawn))
        return figures

    def _clip(self, image_uri: str, mode: str) -> bytes:
        result = self.client.run(
            self.model,
            {
                "prompt": MOTIONS[mode],
                "image_url": image_uri,
                "end_image_url": image_uri,
                "duration": self.duration,
                "resolution": self.resolution,
                # 문구를 모델이 늘려 쓰면 공책 같은 물건이 새로 생기기 쉽다.
                "prompt_expansion_mode": "disabled",
            },
            poll_sec=self.poll_sec,
        )
        url = (result.get("video") or {}).get("url")
        if not url:
            raise GenerationError("영상이 만들어지지 않았어요. 다시 시도해 주세요.")
        return self.client.download(url)

    def make_loops(self, figure_png: bytes, profile: dict, theme: str) -> LoopSet:
        # 영상은 만들 때마다 돈이 든다. 배경을 뺄 수 없는 그림이면 만들기 전에 멈춘다.
        check_stage_picture(figure_png)
        image_uri = _data_uri(figure_png)
        clips: dict[str, KeyedClip] = {}
        with tempfile.TemporaryDirectory() as tmp:
            tmp_dir = Path(tmp)
            for mode in ("study", "break"):
                raw = tmp_dir / f"{mode}-raw.mp4"
                try:
                    raw.write_bytes(self._clip(image_uri, mode))
                    # 두 영상이 같은 자리에 앉도록 공부 영상에서 구한 가운데를 휴식 영상에도 쓴다.
                    study = clips.get("study")
                    center = study.center_x + study.offset_x if study else None
                    clips[mode] = key_clip(raw, tmp_dir / mode, center)
                except GenerationError as exc:
                    if mode == "study":
                        raise
                    # 공부 영상은 이미 돈을 내고 만들었으니 버리지 않는다.
                    logger.warning("break clip failed, reusing the study clip: %s", exc)
                    clips["break"] = clips["study"]

        study, rest = clips["study"], clips["break"]
        return LoopSet(
            study_mp4=study.stacked_mp4,
            break_mp4=rest.stacked_mp4,
            poster_jpg=jpeg(poster_from(study.first_png)),
            icon_png=_icon(study.first_png),
            cutout_png=study.first_png,
            cutout_meta={"style": "stage", "study": _meta(study), "break": _meta(rest)},
        )
