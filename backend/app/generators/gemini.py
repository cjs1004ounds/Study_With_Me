"""Gemini로 그림을 읽고 대사를 쓴다.

두 군데에 쓴다.
- 분석: 올린 그림과 설명을 함께 보고 프로필과 대사를 만든다.
- 대사 다시 쓰기: 자유롭게 적은 말투("츤데레 선배", "말끝에 냥")에 맞춰 대사를 새로 쓴다.

Gemini를 쓸 수 없을 때에도 만들기가 막히면 안 되므로, 실패하면 낱말을 보고 정하는 기본 방식으로 대신한다.
"""

import base64
import json
import logging
import re
from io import BytesIO

import httpx
from PIL import Image
from pydantic import BaseModel, Field, ValidationError

from .analyzers import SYSTEM_PROMPT, HeuristicAnalyzer, parse_profile_json
from .base import Analyzer, GenerationError
from .profile import Lines
from .speech import detect_speech, lines_for

API_URL = "https://generativelanguage.googleapis.com/v1beta"

logger = logging.getLogger(__name__)

# 그림은 생김새만 읽으면 되므로 줄여서 보낸다. 토큰과 전송량이 줄어든다.
MAX_IMAGE_SIDE = 1024

MOMENTS = ("start", "rest", "resume", "finish", "task_done")
MAX_LINES_PER_MOMENT = 5
MAX_LINE_LENGTH = 60

LINES_PROMPT = """너는 공부를 같이 해 주는 캐릭터의 대사를 쓰는 작가다.
사용자가 캐릭터 이름과 말투를 알려 주면 그 말투로 상황별 대사를 쓴다.
반드시 아래 JSON 형식으로만 답한다. 설명이나 코드 블록 표시는 붙이지 않는다.
{
  "lines": {
    "start": ["공부를 시작할 때 할 말 3개"],
    "rest": ["쉬는 시간이 시작될 때 할 말 3개"],
    "resume": ["쉬고 나서 다시 집중할 때 할 말 3개"],
    "finish": ["오늘 공부를 마칠 때 할 말 3개"],
    "task_done": ["할 일 하나를 끝냈을 때 할 말 3개"]
  }
}
규칙:
- 모든 대사는 한국어로, 사용자가 적은 말투를 똑같이 지킨다. 존댓말과 반말을 섞지 않는다.
- 말끝 버릇이나 말버릇을 적어 줬으면 모든 대사에 자연스럽게 넣는다.
- 한 대사는 한두 문장, 25자 안팎으로 짧게 쓴다.
- 공부를 부담스럽게 만드는 말, 다그치는 말, 남과 비교하는 말은 쓰지 않는다.
- 이모지, 따옴표, 괄호로 쓴 행동 묘사는 넣지 않는다."""


def image_part(raw: bytes) -> dict:
    """그림을 줄여서 요청에 넣을 수 있는 형태로 바꾼다."""
    image = Image.open(BytesIO(raw))
    if image.mode != "RGB":
        # 투명한 곳은 흰색으로 채운다.
        background = Image.new("RGB", image.size, (255, 255, 255))
        rgba = image.convert("RGBA")
        background.paste(rgba, mask=rgba.split()[3])
        image = background
    image.thumbnail((MAX_IMAGE_SIDE, MAX_IMAGE_SIDE))
    buffer = BytesIO()
    image.save(buffer, format="JPEG", quality=88)
    return {"inline_data": {"mime_type": "image/jpeg", "data": base64.b64encode(buffer.getvalue()).decode()}}


class GeminiClient:
    def __init__(
        self,
        api_key: str,
        model: str,
        timeout_sec: float = 60.0,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self.model = model
        # 생각하는 정도를 정해서 보냈다가 거절당하면, 그 뒤로는 정하지 않고 보낸다.
        self.thinking_supported = True
        # 키는 주소가 아니라 헤더로 보낸다. 주소는 로그에 남을 수 있다.
        self.http = httpx.Client(
            headers={"x-goog-api-key": api_key, "content-type": "application/json"},
            timeout=timeout_sec,
            transport=transport,
        )

    def generate(self, system: str, parts: list[dict], thinking: str | None = None) -> str:
        """글을 받아 온다. 실패하면 사용자에게 보여 줄 수 있는 GenerationError를 낸다.

        thinking은 답하기 전에 생각하는 정도다 (MINIMAL, LOW, MEDIUM, HIGH). 정하지 않으면 모델의 기본값을 쓴다.
        짧은 말 한두 마디를 받을 때는 낮게 잡아야 빨리 온다.
        """
        body: dict = {
            "system_instruction": {"parts": [{"text": system}]},
            "contents": [{"role": "user", "parts": parts}],
        }
        asked = bool(thinking) and self.thinking_supported
        if asked:
            body["generationConfig"] = {"thinkingConfig": {"thinkingLevel": thinking}}
        response = self._post(body)
        if asked and response.status_code == 400 and "thinking" in response.text.lower():
            # 모델이나 API 판이 이 설정을 받지 않는 경우다. 설정 없이 다시 보내고, 다음부터는 붙이지 않는다.
            logger.warning("gemini rejected the thinking level, sending without it: %s", response.text[:300])
            self.thinking_supported = False
            del body["generationConfig"]
            response = self._post(body)

        if response.status_code >= 400:
            # 원인을 확인할 수 있게 받은 내용을 남긴다. (API 키는 응답에 들어 있지 않다)
            logger.warning("gemini failed: %s %s", response.status_code, response.text[:500])
            self._raise_for(response)

        text = "".join(part.get("text", "") for part in self._parts(response))
        if not text.strip():
            logger.warning("gemini returned empty text")
            raise GenerationError("글을 받아 오지 못했어요. 다시 시도해 주세요.")
        return text

    def _post(self, body: dict) -> httpx.Response:
        try:
            return self.http.post(f"{API_URL}/models/{self.model}:generateContent", json=body)
        except httpx.HTTPError as exc:
            raise GenerationError("글을 쓰는 서버에 연결하지 못했어요.") from exc

    def generate_image(self, parts: list[dict]) -> bytes:
        """그림을 받아 온다. 그림 모델을 쓰는 클라이언트에서만 부른다."""
        try:
            response = self.http.post(
                f"{API_URL}/models/{self.model}:generateContent",
                json={"contents": [{"role": "user", "parts": parts}]},
            )
        except httpx.HTTPError as exc:
            raise GenerationError("그림을 그리는 서버에 연결하지 못했어요.") from exc
        if response.status_code >= 400:
            logger.warning("gemini image failed: %s %s", response.status_code, response.text[:500])
            self._raise_for(response)

        for part in self._parts(response):
            # 응답의 필드 이름은 문서마다 표기가 달라서 둘 다 본다.
            inline = part.get("inlineData") or part.get("inline_data")
            if inline and inline.get("data"):
                return base64.b64decode(inline["data"])
        logger.warning("gemini returned no image")
        raise GenerationError("그림을 받아 오지 못했어요. 다시 시도해 주세요.")

    @staticmethod
    def _parts(response: httpx.Response) -> list[dict]:
        data = response.json()
        candidates = data.get("candidates") or []
        if not candidates:
            reason = (data.get("promptFeedback") or {}).get("blockReason", "")
            logger.warning("gemini returned no candidates: %s", reason or str(data)[:300])
            raise GenerationError("그림이나 설명이 안전 검사에 걸려서 처리하지 못했어요.")
        return (candidates[0].get("content") or {}).get("parts") or []

    @staticmethod
    def _raise_for(response: httpx.Response) -> None:
        code = response.status_code
        body = response.text.lower()
        if code == 429 or "resource_exhausted" in body or "quota" in body:
            raise GenerationError("글을 쓰는 API의 사용 한도를 넘었어요. 잠시 후 다시 해 주세요.")
        if code in (401, 403) or "api key" in body or "api_key" in body:
            raise GenerationError("글을 쓰는 API 키가 올바르지 않거나 권한이 없어요.")
        if code == 404:
            raise GenerationError("설정한 글쓰기 모델을 찾을 수 없어요.")
        raise GenerationError("글을 쓰는 서버에서 오류가 났어요. 잠시 후 다시 해 주세요.")


class GeminiAnalyzer:
    """그림과 설명을 함께 읽어서 프로필을 만든다. 실패하면 기본 분석기로 대신한다."""

    def __init__(self, client: GeminiClient, fallback: Analyzer | None = None) -> None:
        self.client = client
        self.fallback = fallback or HeuristicAnalyzer()

    def analyze(self, images: list[bytes], name: str, personality: str) -> dict:
        parts = [image_part(image) for image in images]
        parts.append({"text": f"캐릭터 이름: {name}\n사용자가 적은 성격과 말투: {personality or '(없음)'}"})
        try:
            return parse_profile_json(self.client.generate(SYSTEM_PROMPT, parts), name)
        except GenerationError as exc:
            logger.warning("gemini analysis failed, using the basic analyzer: %s", exc)
            return self.fallback.analyze(images, name, personality)


class _LinesAnswer(BaseModel):
    lines: dict[str, list[str]] = Field(default_factory=dict)


def _clean(sentences: list[str]) -> list[str]:
    cleaned = []
    for sentence in sentences:
        text = " ".join(str(sentence).split()).strip("\"'“”")
        if text and len(text) <= MAX_LINE_LENGTH and text not in cleaned:
            cleaned.append(text)
    return cleaned[:MAX_LINES_PER_MOMENT]


def parse_lines_json(text: str, name: str, speech_style: str) -> Lines:
    """모델 응답에서 대사를 꺼낸다. 빠진 상황은 낱말로 읽은 말투의 기본 대사로 채운다."""
    match = re.search(r"\{.*\}", text, re.DOTALL)
    if not match:
        raise GenerationError("대사를 읽지 못했어요. 다시 시도해 주세요.")
    try:
        answer = _LinesAnswer.model_validate(json.loads(match.group(0)))
    except (json.JSONDecodeError, ValidationError) as exc:
        raise GenerationError("대사 형식이 올바르지 않아요. 다시 시도해 주세요.") from exc

    written = {moment: _clean(answer.lines.get(moment, [])) for moment in MOMENTS}
    if not any(written.values()):
        raise GenerationError("대사를 받아 오지 못했어요. 다시 시도해 주세요.")

    fallback = lines_for(name, detect_speech(speech_style))
    return Lines(**{moment: written[moment] or getattr(fallback, moment) for moment in MOMENTS})


class GeminiLineWriter:
    """적어 준 말투 그대로 상황별 대사를 쓴다."""

    def __init__(self, client: GeminiClient) -> None:
        self.client = client

    def write(self, name: str, speech_style: str, personality: str = "") -> Lines:
        request = f"캐릭터 이름: {name}\n말투: {speech_style}"
        if personality.strip():
            request += f"\n처음에 적어 준 성격 설명: {personality.strip()}"
        text = self.client.generate(LINES_PROMPT, [{"text": request}])
        return parse_lines_json(text, name, speech_style)


PAINT_PROMPT = """The first image is an empty stage: a flat green background with a flat magenta desk across the bottom.
The other images show a character. Draw that character on the stage.

- Redraw the character as a cute mini figure with a slightly large head and a small body, about 3 heads tall.
- Keep the character recognizable. Keep the same hairstyle and hair length: long straight hair stays long and straight.
- Keep the same eye color and eye shape, the same face shape, the same outfit and the same colors.
- Do not make the cheeks puffy and do not make the face rounder than in the character images.
- The character sits behind the magenta desk, seen from the front, centered, upper body only.
- Draw the character large: the top of the head is close to the top edge of the image,
  and the head and upper body fill most of the height above the desk.
- Both forearms rest on top of the desk with the hands side by side in front of the chest.
- The hands and wrists lie clearly on the desk surface: they overlap the magenta area below its top edge
  by about the height of a hand. They do not just touch the edge.
- The right hand holds a pencil.
- The body and the hair below the desk top are hidden behind the desk.
- Nothing else is on the desk: no notebook, no paper, no objects.
- Keep the desk exactly as it is: the same flat solid magenta, the same straight top edge, no outline, no shading.
- Keep the background exactly as it is: the same flat solid green, no shadows, no gradient, nothing added.
- Even soft lighting, clean outlines. No green or magenta anywhere on the character. No text.
- Keep the image the same size and shape as the first image."""


class GeminiPainter:
    """캐릭터 그림을 보고 책상에 앉은 무대 그림을 그린다."""

    def __init__(self, client: GeminiClient) -> None:
        self.client = client

    def paint(self, template: bytes, sources: list[bytes]) -> bytes:
        # 빈 무대를 먼저 건네면 크기와 책상 모양이 그대로 유지된다.
        parts = [image_part(template), *[image_part(source) for source in sources[:3]], {"text": PAINT_PROMPT}]
        return self.client.generate_image(parts)
