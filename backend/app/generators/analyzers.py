"""캐릭터 이미지 분석기"""

import base64
import colorsys
import json
import re
from collections import Counter
from io import BytesIO

import httpx
from PIL import Image

from .base import GenerationError
from .profile import CharacterProfile, Lines, Palette
from .speech import detect_speech, lines_for

KEYWORD_SPLIT = re.compile(r"[,\n/|]+|\s{2,}")


def _hex(rgb: tuple[int, int, int]) -> str:
    return "#{:02x}{:02x}{:02x}".format(*rgb)


def dominant_colors(image_bytes: bytes, count: int = 3) -> list[str]:
    """배경으로 보이는 흰색, 검은색 계열을 빼고 많이 쓰인 색을 고른다."""
    image = Image.open(BytesIO(image_bytes)).convert("RGBA")
    image.thumbnail((160, 160))

    pixels = []
    raw = image.tobytes()
    for i in range(0, len(raw), 4):
        r, g, b, a = raw[i], raw[i + 1], raw[i + 2], raw[i + 3]
        if a < 128:
            continue
        brightness = (r + g + b) / 3
        spread = max(r, g, b) - min(r, g, b)
        if brightness > 235 or brightness < 50:
            continue
        if spread < 12 and brightness > 200:
            continue
        # 비슷한 색끼리 묶어서 센다.
        pixels.append((r // 24 * 24 + 12, g // 24 * 24 + 12, b // 24 * 24 + 12))

    if not pixels:
        return ["#f5a04a", "#e58a35", "#5f9e5a"]

    ranked = [color for color, _ in Counter(pixels).most_common(40)]
    picked: list[tuple[int, int, int]] = []
    for color in ranked:
        if all(sum(abs(a - b) for a, b in zip(color, other, strict=True)) > 90 for other in picked):
            picked.append(color)
        if len(picked) == count:
            break
    while len(picked) < count:
        picked.append(picked[-1])
    return [_hex(color) for color in picked]


def color_name(hex_color: str) -> str:
    """#RRGGBB 색을 '초록빛', '갈색' 같은 한국어 색 이름으로 바꾼다."""
    r, g, b = (int(hex_color[i : i + 2], 16) / 255 for i in (1, 3, 5))
    hue, lightness, saturation = colorsys.rgb_to_hls(r, g, b)
    if saturation < 0.15:
        if lightness >= 0.8:
            return "흰색"
        return "검은색" if lightness <= 0.2 else "회색"
    degree = hue * 360
    if 15 <= degree < 45 and lightness < 0.45:
        return "갈색"
    steps = (
        (15, "붉은빛"),
        (45, "주황빛"),
        (70, "노란빛"),
        (100, "연둣빛"),
        (160, "초록빛"),
        (200, "하늘빛"),
        (250, "파란빛"),
        (290, "보랏빛"),
        (340, "분홍빛"),
    )
    for limit, name in steps:
        if degree < limit:
            return name
    return "붉은빛"


def _summary(name: str, personality: str, main_color: str) -> str:
    color = color_name(main_color)
    first = f"{color}이 도는 {name}" if color.endswith("빛") else f"{color}이 잘 어울리는 {name}"
    if personality:
        return f"{first}. {personality.rstrip('.')}."
    return f"{first}. 책상 앞에서 같이 공부해 줄 친구예요."


def _keywords(personality: str) -> list[str]:
    words = [word.strip() for word in KEYWORD_SPLIT.split(personality) if word.strip()]
    return words[:6]


class HeuristicAnalyzer:
    """외부 API 없이 색을 뽑고, 사용자가 적은 설명의 낱말을 보고 말투를 정하는 기본 분석기."""

    def analyze(self, images: list[bytes], name: str, personality: str) -> dict:
        colors = dominant_colors(images[0])
        keywords = _keywords(personality)
        speech = detect_speech(personality)
        profile = CharacterProfile(
            summary=_summary(name, personality, colors[0]),
            appearance=[f"주요 색상 {colors[0]}", f"보조 색상 {colors[1]}"],
            palette=Palette(primary=colors[0], secondary=colors[1], accent=colors[2]),
            personality_keywords=keywords,
            speech_style=speech.label,
            props=["노트", "연필", "머그컵"],
            lines=lines_for(name, speech),
            image_prompt=(
                f"3D figurine style character named {name}, sitting at a wooden desk, studying, "
                f"soft warm lighting, main color {colors[0]}, cozy room"
            ),
        )
        return profile.model_dump()


SYSTEM_PROMPT = """너는 캐릭터 이미지를 보고 공부 친구 캐릭터 프로필을 만드는 도우미다.
반드시 아래 JSON 형식으로만 답한다. 설명이나 코드 블록 표시는 붙이지 않는다.
{
  "summary": "캐릭터를 한두 문장으로 소개",
  "appearance": ["눈에 띄는 외형 특징을 짧은 구절로 3~6개"],
  "palette": {"primary": "#RRGGBB", "secondary": "#RRGGBB", "accent": "#RRGGBB"},
  "personality_keywords": ["성격 키워드 2~4개"],
  "speech_style": "말투를 짧게",
  "props": ["캐릭터와 어울리는 책상 위 소품 2~4개"],
  "lines": {
    "start": ["집중을 시작할 때 할 말 3개"],
    "rest": ["쉬는 시간이 시작될 때 할 말 3개"],
    "resume": ["다시 집중할 때 할 말 3개"],
    "finish": ["공부를 마칠 때 할 말 3개"],
    "task_done": ["할 일 하나를 끝냈을 때 할 말 3개"]
  },
  "image_prompt": "영어로 쓴 이미지 생성 프롬프트. 3D figurine style, 책상 앞에 앉아 공부하는 정면 구도, 외형 특징 포함"
}
대사는 한국어로, 사용자가 적은 성격과 말투를 따르고 한 문장 20자 안팎으로 짧게 쓴다.
존댓말과 반말은 사용자가 적은 대로 모든 대사에서 똑같이 지킨다. 적지 않았으면 반말로 쓴다.
공부를 부담스럽게 만드는 말, 다그치는 말은 쓰지 않는다.
이미지에 실존 인물이 있으면 외형을 묘사하지 말고 summary에 "실존 인물로 보이는 이미지"라고만 적는다."""


class AnthropicAnalyzer:
    """Vision 모델로 이미지와 설명을 분석한다. API 키가 필요하다."""

    def __init__(self, api_key: str, model: str, timeout: float = 60.0) -> None:
        self.api_key = api_key
        self.model = model
        self.timeout = timeout

    def analyze(self, images: list[bytes], name: str, personality: str) -> dict:
        content: list[dict] = [
            {
                "type": "image",
                "source": {"type": "base64", "media_type": "image/png", "data": base64.b64encode(image).decode()},
            }
            for image in images
        ]
        content.append(
            {
                "type": "text",
                "text": f"캐릭터 이름: {name}\n사용자가 적은 성격과 말투: {personality or '(없음)'}",
            }
        )

        try:
            response = httpx.post(
                "https://api.anthropic.com/v1/messages",
                headers={
                    "x-api-key": self.api_key,
                    "anthropic-version": "2023-06-01",
                    "content-type": "application/json",
                },
                json={
                    "model": self.model,
                    "max_tokens": 1500,
                    "system": SYSTEM_PROMPT,
                    "messages": [{"role": "user", "content": content}],
                },
                timeout=self.timeout,
            )
            response.raise_for_status()
        except httpx.HTTPError as exc:
            raise GenerationError("이미지 분석 서버에 연결하지 못했어요.") from exc

        text = "".join(block.get("text", "") for block in response.json().get("content", []))
        return parse_profile_json(text, name)


def parse_profile_json(text: str, name: str) -> dict:
    """모델 응답에서 JSON을 꺼내 검증한다. 빠진 대사는 기본 대사로 채운다."""
    match = re.search(r"\{.*\}", text, re.DOTALL)
    if not match:
        raise GenerationError("분석 결과를 읽지 못했어요. 다시 시도해 주세요.")
    try:
        data = json.loads(match.group(0))
        profile = CharacterProfile.model_validate(data)
    except (json.JSONDecodeError, ValueError) as exc:
        raise GenerationError("분석 결과 형식이 올바르지 않아요. 다시 시도해 주세요.") from exc

    # 빠진 대사는 모델이 정한 말투에 맞춰서 채운다.
    fallback = lines_for(name, detect_speech(profile.speech_style))
    lines = Lines(
        start=profile.lines.start or fallback.start,
        rest=profile.lines.rest or fallback.rest,
        resume=profile.lines.resume or fallback.resume,
        finish=profile.lines.finish or fallback.finish,
        task_done=profile.lines.task_done or fallback.task_done,
    )
    return profile.model_copy(update={"lines": lines}).model_dump()
