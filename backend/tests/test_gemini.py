import base64
import json
from io import BytesIO

import httpx
import pytest
from PIL import Image

from app.generators import factory
from app.generators.base import GenerationError
from app.generators.gemini import (
    GeminiAnalyzer,
    GeminiClient,
    GeminiLineWriter,
    image_part,
    parse_lines_json,
)
from tests.test_generators import make_png

MODEL = "gemini-test"

PROFILE = {
    "summary": "금빛 머리의 다정한 친구",
    "appearance": ["긴 금발", "남색 교복", "빨간 리본"],
    "palette": {"primary": "#E8C46A", "secondary": "#2F3B5C", "accent": "#E2553D"},
    "personality_keywords": ["다정함", "꼼꼼함"],
    "speech_style": "다정한 존댓말",
    "props": ["공책", "연필"],
    "lines": {
        "start": ["오늘도 같이 해 봐요."],
        "rest": ["잠깐 쉬어요."],
        "resume": ["다시 해 볼까요?"],
        "finish": ["수고했어요."],
        "task_done": ["하나 끝냈네요."],
    },
    "image_prompt": "a girl studying at a desk",
}

LINES = {
    "lines": {
        "start": ["시작하자냥.", "같이 하자냥."],
        "rest": ["쉬자냥."],
        "resume": ["다시 하자냥."],
        "finish": ["수고했다냥."],
        "task_done": ["잘했다냥."],
    }
}


def answer(text: str) -> httpx.Response:
    return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": text}]}, "finishReason": "STOP"}]})


def make_client(handler) -> tuple[GeminiClient, list[httpx.Request]]:
    seen: list[httpx.Request] = []

    def server(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return handler(request)

    return GeminiClient("secret-key", MODEL, timeout_sec=5, transport=httpx.MockTransport(server)), seen


def test_request_carries_key_in_header_and_image_inline():
    client, seen = make_client(lambda request: answer(json.dumps(PROFILE)))

    GeminiAnalyzer(client).analyze([make_png((230, 190, 90))], "마히루", "존댓말")

    request = seen[0]
    assert str(request.url) == f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent"
    # 키는 주소에 넣지 않는다.
    assert "secret-key" not in str(request.url)
    assert request.headers["x-goog-api-key"] == "secret-key"

    body = json.loads(request.content)
    assert "JSON" in body["system_instruction"]["parts"][0]["text"]
    image, text = body["contents"][0]["parts"]
    assert image["inline_data"]["mime_type"] == "image/jpeg"
    assert Image.open(BytesIO(base64.b64decode(image["inline_data"]["data"]))).format == "JPEG"
    assert "마히루" in text["text"] and "존댓말" in text["text"]


def test_analyzer_returns_the_model_profile():
    client, _ = make_client(lambda request: answer("```json\n" + json.dumps(PROFILE) + "\n```"))

    profile = GeminiAnalyzer(client).analyze([make_png((230, 190, 90))], "마히루", "존댓말")

    assert profile["summary"] == "금빛 머리의 다정한 친구"
    assert profile["palette"]["primary"] == "#e8c46a"
    assert profile["lines"]["task_done"] == ["하나 끝냈네요."]


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(429, json={"error": {"status": "RESOURCE_EXHAUSTED", "message": "quota"}}),
        httpx.Response(400, json={"error": {"status": "INVALID_ARGUMENT", "message": "API key not valid"}}),
        httpx.Response(404, json={"error": {"status": "NOT_FOUND"}}),
        httpx.Response(500, text="oops"),
        httpx.Response(200, json={"promptFeedback": {"blockReason": "SAFETY"}}),
        httpx.Response(200, json={"candidates": [{"finishReason": "MAX_TOKENS"}]}),
        answer("죄송하지만 그릴 수 없어요."),
    ],
)
def test_analyzer_falls_back_when_the_model_fails(response):
    client, _ = make_client(lambda request: response)

    profile = GeminiAnalyzer(client).analyze([make_png((60, 140, 220))], "마히루", "차분한 존댓말")

    # 기본 분석기가 낱말을 보고 정한 결과
    assert profile["speech_style"] == "차분한 존댓말"
    assert profile["lines"]["start"][0] == "천천히 시작해 봐요."


def test_analyzer_falls_back_when_the_network_is_down():
    def down(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("no route")

    client, _ = make_client(down)

    profile = GeminiAnalyzer(client).analyze([make_png((60, 140, 220))], "귤이", "")

    assert profile["speech_style"] == "다정한 반말"


@pytest.mark.parametrize(
    ("status", "body", "expected"),
    [
        (429, {"error": {"status": "RESOURCE_EXHAUSTED"}}, "한도"),
        (400, {"error": {"message": "API key not valid. Please pass a valid API key."}}, "API 키"),
        (403, {"error": {"status": "PERMISSION_DENIED"}}, "API 키"),
        (404, {"error": {"status": "NOT_FOUND"}}, "모델"),
        (503, {"error": {"status": "UNAVAILABLE"}}, "오류"),
    ],
)
def test_client_explains_failures(status, body, expected, caplog):
    client, _ = make_client(lambda request: httpx.Response(status, json=body))

    with caplog.at_level("WARNING"), pytest.raises(GenerationError, match=expected):
        client.generate("system", [{"text": "hi"}])

    assert str(status) in caplog.text
    assert "secret-key" not in caplog.text


def test_image_part_shrinks_large_images_and_fills_transparency():
    image = Image.new("RGBA", (3000, 1500), (0, 0, 0, 0))
    buffer = BytesIO()
    image.save(buffer, format="PNG")

    part = image_part(buffer.getvalue())

    sent = Image.open(BytesIO(base64.b64decode(part["inline_data"]["data"])))
    assert sent.size == (1024, 512)
    assert sent.getpixel((10, 10)) == (255, 255, 255)


def test_line_writer_keeps_the_written_speech():
    client, seen = make_client(lambda request: answer(json.dumps(LINES, ensure_ascii=False)))

    lines = GeminiLineWriter(client).write("나비", "말끝에 냥을 붙이는 반말", "장난기 많음")

    assert lines.start == ["시작하자냥.", "같이 하자냥."]
    assert lines.task_done == ["잘했다냥."]
    sent = json.loads(seen[0].content)["contents"][0]["parts"][0]["text"]
    assert "나비" in sent and "말끝에 냥" in sent and "장난기 많음" in sent


def test_lines_are_cleaned_and_missing_moments_filled():
    text = json.dumps(
        {
            "lines": {
                "start": ['  "시작해요."  ', "시작해요.", "", "가" * 80],
                "rest": [],
                "resume": ["a", "b", "c", "d", "e", "f", "g"],
            }
        },
        ensure_ascii=False,
    )

    lines = parse_lines_json(text, "루나", "차분한 존댓말")

    # 따옴표와 빈칸을 떼고, 겹치는 것과 너무 긴 것은 버린다.
    assert lines.start == ["시작해요."]
    assert len(lines.resume) == 5
    # 빠진 상황은 낱말로 읽은 말투의 기본 대사로 채운다.
    assert lines.rest[0] == "잠깐 쉬어 가요."
    assert lines.finish[0] == "오늘도 수고 많았어요."


@pytest.mark.parametrize("text", ["대사를 쓸 수 없어요.", "{not json}", '{"lines": {}}', '{"lines": {"start": [""]}}'])
def test_unusable_lines_are_rejected(text):
    with pytest.raises(GenerationError):
        parse_lines_json(text, "루나", "존댓말")


class FakeWriter:
    def __init__(self, fail: bool = False) -> None:
        self.calls = 0
        self.fail = fail

    def write(self, name, speech_style, personality=""):
        self.calls += 1
        if self.fail:
            raise GenerationError("한도를 넘었어요.")
        return parse_lines_json(json.dumps(LINES, ensure_ascii=False), name, speech_style)


@pytest.fixture
def character_id(client, headers, png_bytes, logged_in):
    files = [("images", ("a.png", png_bytes(color=(245, 160, 74)), "image/png"))]
    data = {"name": "나비", "personality": "장난기 많음", "rights_confirmed": "true"}
    return client.post("/api/characters", data=data, files=files, headers=headers).json()["id"]


def suggest(client, headers, character_id, style):
    return client.post(f"/api/characters/{character_id}/profile/lines", json={"speech_style": style}, headers=headers)


def test_endpoint_uses_the_writer_when_connected(client, headers, character_id, monkeypatch):
    writer = FakeWriter()
    monkeypatch.setattr(factory, "get_line_writer", lambda: writer)

    body = suggest(client, headers, character_id, "  말끝에 냥을 붙이는 반말  ").json()

    # 적어 준 말투를 바꾸지 않고 그대로 돌려준다.
    assert body["speech_style"] == "말끝에 냥을 붙이는 반말"
    assert body["lines"]["start"] == ["시작하자냥.", "같이 하자냥."]
    assert writer.calls == 1


def test_endpoint_falls_back_when_the_writer_fails(client, headers, character_id, monkeypatch):
    monkeypatch.setattr(factory, "get_line_writer", lambda: FakeWriter(fail=True))

    body = suggest(client, headers, character_id, "밝은 존댓말").json()

    assert body["speech_style"] == "밝은 존댓말"
    assert body["lines"]["start"][0] == "좋아요, 오늘도 시작해 봐요!"


def test_endpoint_skips_the_writer_when_nothing_is_written(client, headers, character_id, monkeypatch):
    writer = FakeWriter()
    monkeypatch.setattr(factory, "get_line_writer", lambda: writer)

    body = suggest(client, headers, character_id, "   ").json()

    assert writer.calls == 0
    assert body["speech_style"] == "다정한 반말"


def test_endpoint_stops_calling_the_writer_after_the_daily_limit(client, headers, character_id, monkeypatch):
    from app.config import get_settings

    writer = FakeWriter()
    monkeypatch.setattr(factory, "get_line_writer", lambda: writer)
    monkeypatch.setattr(get_settings(), "daily_line_rewrite_limit", 2)

    for _ in range(3):
        body = suggest(client, headers, character_id, "차분한 존댓말").json()

    assert writer.calls == 2
    # 횟수를 다 쓰면 정해 둔 대사로 바꿔 준다.
    assert body["lines"]["start"][0] == "천천히 시작해 봐요."


def test_factory_uses_gemini_only_with_a_key(monkeypatch):
    from app.config import get_settings
    from app.generators.analyzers import HeuristicAnalyzer

    settings = get_settings()
    monkeypatch.setattr(settings, "analyzer", "gemini")
    monkeypatch.setattr(settings, "gemini_api_key", None)
    assert isinstance(factory.get_analyzer(), HeuristicAnalyzer)
    assert factory.get_line_writer() is None

    monkeypatch.setattr(settings, "gemini_api_key", "key")
    assert isinstance(factory.get_analyzer(), GeminiAnalyzer)
    assert isinstance(factory.get_line_writer(), GeminiLineWriter)
