"""fal.ai 영상 생성 API 연동.

장면 그림(캐릭터가 책상에 앉아 있는 가로 그림)은 사용자가 직접 만들어서 올리고,
여기서는 그 그림을 움직이는 영상으로 바꾸는 일만 한다.

같은 그림을 첫 장면과 끝 장면으로 함께 넘기면 영상이 처음 모습으로 돌아오며 끝나서,
반복 재생해도 이어지는 부분이 눈에 띄지 않는다.

요청은 fal의 대기열 API를 쓴다. 작업을 등록하고, 끝날 때까지 상태를 확인한 뒤 결과를 받는다.
https://fal.ai/docs/documentation/model-apis/inference/queue
"""

from __future__ import annotations

import base64
import logging
import tempfile
import time
from io import BytesIO
from pathlib import Path

import httpx
from PIL import Image

from ..images import is_scene_shape
from .base import GenerationError, LoopSet
from .media import first_frame, icon_from, jpeg, transcode

QUEUE_URL = "https://queue.fal.run"

logger = logging.getLogger(__name__)

# 응답에 이런 말이 있으면 내용 검사에 걸린 것으로 본다.
SAFETY_WORDS = ("content_policy", "content policy", "safety", "moderation", "sensitive", "nsfw", "prohibited")

_KEEP_STILL = (
    "Her face, hairstyle and outfit stay exactly the same as in the first frame. "
    "Static camera, no camera movement, no zoom. Anime style. "
    "The video ends in the same pose as the first frame so it can loop seamlessly."
)

MOTIONS = {
    "study": (
        "The character keeps writing in the notebook with a pencil. Only the writing hand and the pencil move gently. "
        "The eyes stay open the whole time, looking down at the notebook, with one quick natural blink at most. "
        "The head stays in the same position. Rain keeps falling outside the window. " + _KEEP_STILL
    ),
    "break": (
        "The character takes a short break: puts the pencil down, stretches both arms up with a small relaxed smile, "
        "takes a slow breath, then lowers the arms and returns to the starting pose. "
        "The eyes stay open. Rain keeps falling outside the window. " + _KEEP_STILL
    ),
}


def _data_uri(png: bytes) -> str:
    return "data:image/png;base64," + base64.b64encode(png).decode("ascii")


def _prepare_scene(raw: bytes, max_width: int = 1376) -> bytes:
    """투명한 부분을 없애고, 너무 크면 줄여서 PNG로 만든다."""
    image = Image.open(BytesIO(raw))
    if image.mode != "RGB":
        background = Image.new("RGB", image.size, "#ffffff")
        rgba = image.convert("RGBA")
        background.paste(rgba, mask=rgba.split()[-1])
        image = background
    if image.width > max_width:
        image = image.resize((max_width, round(image.height * max_width / image.width)), Image.LANCZOS)
    buffer = BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


class FalClient:
    def __init__(self, api_key: str, timeout_sec: int = 900, transport: httpx.BaseTransport | None = None) -> None:
        self.timeout_sec = timeout_sec
        self.http = httpx.Client(
            headers={"Authorization": f"Key {api_key}"},
            timeout=httpx.Timeout(60, read=120),
            transport=transport,
        )
        # 결과 파일은 다른 서버(CDN)에 있어서 API 키를 붙이지 않는 별도 연결로 받는다.
        self.files = httpx.Client(timeout=120, follow_redirects=True, transport=transport)

    def _check(self, response: httpx.Response, stage: str) -> None:
        """실패한 응답을 사용자에게 보여 줄 문구로 바꾼다. stage는 submit, status, result 중 하나."""
        if response.status_code < 400:
            return
        # 원인을 나중에 확인할 수 있도록 받은 내용을 그대로 남긴다. (API 키는 응답에 들어 있지 않다)
        logger.warning("fal %s failed: %s %s", stage, response.status_code, response.text[:800])

        code = response.status_code
        body = response.text.lower()
        if code == 402 or "balance" in body or "credit" in body:
            raise GenerationError("영상 생성 크레딧이 부족해요.")
        if any(word in body for word in SAFETY_WORDS):
            raise GenerationError("그림이나 동작이 영상 생성 서비스의 안전 검사에 걸렸어요. 다른 그림으로 해 보세요.")
        if code == 429:
            raise GenerationError("영상 생성 요청이 몰려 있어요. 잠시 후 다시 해 주세요.")
        if stage == "result":
            # 작업이 등록된 뒤의 실패는 키 문제가 아니라 요청 내용이나 서비스 쪽 문제다.
            if code in (400, 403, 422):
                raise GenerationError("영상 생성 요청이 거절됐어요. 다른 그림으로 다시 해 보세요.")
            raise GenerationError("영상을 만드는 중에 오류가 났어요. 잠시 후 다시 해 주세요.")
        if code in (401, 403):
            raise GenerationError("영상 생성 API 키가 올바르지 않거나 권한이 없어요.")
        if code == 422:
            raise GenerationError("영상 생성 요청을 처리할 수 없어요. 다른 그림으로 다시 해 보세요.")
        raise GenerationError("영상 생성 서버에서 오류가 났어요. 잠시 후 다시 해 주세요.")

    def run(self, model: str, payload: dict, poll_sec: float = 3.0) -> dict:
        """작업을 등록하고 끝날 때까지 기다린 뒤 결과를 돌려준다."""
        try:
            submitted = self.http.post(f"{QUEUE_URL}/{model}", json=payload)
            self._check(submitted, "submit")
            job = submitted.json()
            # 상태와 결과 주소는 직접 만들지 않고 응답에 들어 있는 것을 쓴다.
            status_url, response_url = job["status_url"], job["response_url"]

            deadline = time.monotonic() + self.timeout_sec
            while True:
                status = self.http.get(status_url)
                self._check(status, "status")
                # 실패하거나 취소된 작업도 COMPLETED로 끝나고, 실패 여부는 결과를 받을 때 알 수 있다.
                if status.json().get("status") == "COMPLETED":
                    break
                if time.monotonic() >= deadline:
                    raise GenerationError("영상 생성이 너무 오래 걸려 중단했어요.")
                time.sleep(poll_sec)

            result = self.http.get(response_url)
            self._check(result, "result")
            return result.json()
        except httpx.HTTPError as exc:
            raise GenerationError("영상 생성 서버에 연결하지 못했어요.") from exc
        except (KeyError, ValueError) as exc:
            raise GenerationError("영상 생성 서버의 응답을 이해하지 못했어요.") from exc

    def download(self, url: str) -> bytes:
        try:
            response = self.files.get(url)
            response.raise_for_status()
        except httpx.HTTPError as exc:
            raise GenerationError("만들어진 영상을 내려받지 못했어요.") from exc
        return response.content


class FalGenerator:
    def __init__(
        self,
        client: FalClient,
        model: str,
        resolution: str = "768P",
        duration: float = 5,
        prompt_expansion: str = "balanced",
        poll_sec: float = 3.0,
    ) -> None:
        self.client = client
        self.model = model
        self.resolution = resolution
        self.duration = duration
        self.prompt_expansion = prompt_expansion
        self.poll_sec = poll_sec

    def make_figures(self, profile: dict, sources: list[bytes], theme: str, count: int) -> list[bytes]:
        """올린 장면 그림을 그대로 쓴다. 그림은 사용자가 미리 만들어 온다."""
        if not sources:
            raise GenerationError("장면 그림이 없어요.")
        scene = _prepare_scene(sources[0])
        with Image.open(BytesIO(scene)) as image:
            if not is_scene_shape(image.width, image.height):
                raise GenerationError("가로로 긴 그림을 올려 주세요. (예: 1280x704)")
        return [scene]

    def _clip(self, image_uri: str, mode: str) -> bytes:
        result = self.client.run(
            self.model,
            {
                "prompt": MOTIONS[mode],
                "image_url": image_uri,
                "end_image_url": image_uri,
                "duration": self.duration,
                "resolution": self.resolution,
                "prompt_expansion_mode": self.prompt_expansion,
            },
            poll_sec=self.poll_sec,
        )
        url = (result.get("video") or {}).get("url")
        if not url:
            raise GenerationError("영상이 만들어지지 않았어요. 다시 시도해 주세요.")
        return self.client.download(url)

    def make_loops(self, figure_png: bytes, profile: dict, theme: str) -> LoopSet:
        image_uri = _data_uri(figure_png)
        results: dict[str, tuple[bytes, bytes]] = {}
        poster = None
        with tempfile.TemporaryDirectory() as tmp:
            tmp_dir = Path(tmp)
            for mode in ("study", "break"):
                raw = tmp_dir / f"{mode}-raw.mp4"
                try:
                    raw.write_bytes(self._clip(image_uri, mode))
                except GenerationError as exc:
                    if mode == "study":
                        raise
                    # 공부 영상은 이미 돈을 내고 만들었으니 버리지 않는다.
                    # 휴식 영상만 실패하면 공부 영상을 휴식 시간에도 보여 준다.
                    logger.warning("break clip failed, reusing the study clip: %s", exc)
                    results["break"] = results["study"]
                    continue
                # 이미 처음과 끝이 같은 영상이라 이음새를 섞지 않는다.
                # 그림체가 뭉개지지 않도록 중간 프레임도 만들어 넣지 않고, 소리만 뺀다.
                results[mode] = transcode(raw, tmp_dir / mode, interpolate=False)
                if mode == "study":
                    poster = first_frame(raw)

        assert poster is not None
        return LoopSet(
            study_webm=results["study"][0],
            study_mp4=results["study"][1],
            break_webm=results["break"][0],
            break_mp4=results["break"][1],
            poster_jpg=jpeg(poster),
            icon_png=icon_from(poster),
        )
