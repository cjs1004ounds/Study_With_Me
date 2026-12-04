"""공부하는 동안 모델을 쓰는 기능: 말 걸기, 마칠 때 한마디, 할 일 나누기"""

import json

import httpx
import pytest

from app.config import get_settings
from app.generators import factory
from app.generators.base import GenerationError
from app.generators.buddy import (
    DaySummary,
    GeminiBuddy,
    Moment,
    TalkTurn,
    WeekSummary,
    clean_reply,
    duration,
    parse_steps_json,
    persona,
)
from app.generators.gemini import GeminiClient
from app.generators.profile import CharacterProfile, Lines

PROFILE = CharacterProfile(
    summary="노란 리본을 한 고양이",
    personality_keywords=["장난기", "다정함"],
    speech_style="말끝에 냥을 붙이는 반말",
    lines=Lines(start=["시작하자냥."], rest=["좀 쉬자냥."], finish=["수고했다냥."]),
)


def answering(text: str, seen: list[dict]) -> GeminiClient:
    """정해 둔 글을 돌려주고, 받은 요청을 seen에 남기는 클라이언트"""

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(json.loads(request.content))
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": text}]}}]})

    return GeminiClient("test-key", "gemini-test", transport=httpx.MockTransport(handler))


def test_persona_carries_the_speech_and_sample_lines():
    text = persona("나비", PROFILE)

    assert '"나비"' in text
    assert "말끝에 냥을 붙이는 반말" in text
    assert "시작하자냥." in text


def test_reply_sends_the_situation_and_the_talk_so_far():
    seen: list[dict] = []
    buddy = GeminiBuddy(answering("조금만 더 하면 된다냥.", seen))

    reply = buddy.reply(
        "나비",
        PROFILE,
        "졸려",
        [TalkTurn(mine=True, text="안녕"), TalkTurn(mine=False, text="왔냥.")],
        Moment(phase="focus", today_minutes=40, current_task="수학 3단원"),
    )

    assert reply == "조금만 더 하면 된다냥."
    system = seen[0]["system_instruction"]["parts"][0]["text"]
    request = seen[0]["contents"][0]["parts"][0]["text"]
    assert "연인 역할을 하지 않는다" in system
    assert "109" in system
    assert "집중 시간" in request and "40분" in request and "수학 3단원" in request
    # 한두 마디는 생각하는 단계를 낮춰서 빨리 받는다.
    assert seen[0]["generationConfig"] == {"thinkingConfig": {"thinkingLevel": "MINIMAL"}}
    assert "나: 안녕\n나비: 왔냥.\n나: 졸려" in request


@pytest.mark.parametrize(
    ("raw", "cleaned"),
    [
        ('  "잘했다냥."  ', "잘했다냥."),
        ("나비: 잘했다냥.", "잘했다냥."),
        ("잘했다냥.\n조금만\n더 하자냥.", "잘했다냥. 조금만 더 하자냥."),
    ],
)
def test_reply_is_tidied_into_one_line(raw, cleaned):
    assert clean_reply(raw, "나비") == cleaned


def test_long_reply_is_cut_at_a_sentence_end():
    reply = clean_reply("오늘도 열심히 했다냥. " * 20, "나비")

    assert len(reply) <= 160
    assert reply.endswith("냥.")


def test_long_reply_is_not_cut_inside_a_word():
    # 문장 부호가 없으면 길이에서 자르고, "요"나 "다" 글자에서 끊지 않는다.
    first = "오늘은 공부하다가 요리 이야기를 꽤 길게 했다냥."
    reply = clean_reply(first + " " + "요리는 즐겁고 " * 40, "나비")

    assert reply == first


@pytest.mark.parametrize(("minutes", "text"), [(0, "0분"), (45, "45분"), (60, "1시간"), (246, "4시간 6분")])
def test_duration_reads_like_speech(minutes, text):
    assert duration(minutes) == text


def test_thinking_level_is_dropped_when_the_api_rejects_it():
    seen: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        seen.append(body)
        if "generationConfig" in body:
            return httpx.Response(400, json={"error": {"message": "Unknown name thinkingLevel"}})
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": "좋다냥."}]}}]})

    client = GeminiClient("test-key", "gemini-test", transport=httpx.MockTransport(handler))

    assert client.generate("규칙", [{"text": "안녕"}], "MINIMAL") == "좋다냥."
    assert ["generationConfig" in body for body in seen] == [True, False]
    # 한 번 거절당하면 다음부터는 붙이지 않는다.
    assert client.generate("규칙", [{"text": "안녕"}], "MINIMAL") == "좋다냥."
    assert ["generationConfig" in body for body in seen] == [True, False, False]


def test_empty_reply_is_an_error():
    with pytest.raises(GenerationError):
        clean_reply('  ""  ', "나비")


def test_finish_remark_only_gets_what_happened_today():
    seen: list[dict] = []
    buddy = GeminiBuddy(answering("수학 끝낸 거 멋지다냥.", seen))

    line = buddy.finish_remark(
        "나비", PROFILE, DaySummary(today_minutes=95, goal_minutes=120, streak_days=3, done_tasks=["수학 3단원"])
    )

    assert line == "수학 끝낸 거 멋지다냥."
    request = seen[0]["contents"][0]["parts"][0]["text"]
    assert "오늘 공부한 시간: 1시간 35분" in request
    assert "하루 목표: 2시간 (아직 못 채움)" in request
    assert "연속으로 공부한 날: 3일" in request
    assert "오늘 끝낸 일: 수학 3단원" in request


def test_start_greeting_gets_the_pending_tasks_and_yesterday():
    seen: list[dict] = []
    buddy = GeminiBuddy(answering("어제도 왔었냥. 오늘은 수학 3단원부터 하자냥.", seen))
    day = DaySummary(yesterday_minutes=45, streak_days=4, goal_minutes=120, pending_tasks=["수학 3단원", "영어 단어"])

    line = buddy.start_greeting("나비", PROFILE, day)

    assert line == "어제도 왔었냥. 오늘은 수학 3단원부터 하자냥."
    system = seen[0]["system_instruction"]["parts"][0]["text"]
    request = seen[0]["contents"][0]["parts"][0]["text"]
    assert "첫 인사" in system
    assert "어제 공부한 시간: 45분" in request
    assert "연속으로 공부한 날: 4일" in request
    assert "남은 할 일(순서대로): 수학 3단원, 영어 단어" in request


def test_week_review_gets_the_days_and_the_week_before():
    seen: list[dict] = []
    buddy = GeminiBuddy(answering("수요일에 제일 오래 했다냥. 다음 주엔 월요일에 십 분만 먼저 앉아 보자냥.", seen))
    week = WeekSummary(days=[("12월 1일(월)", 0), ("12월 2일(화)", 30), ("12월 3일(수)", 90)], previous_minutes=200)

    text = buddy.week_review("나비", PROFILE, week)

    assert text.startswith("수요일에 제일 오래 했다냥.")
    system = seen[0]["system_instruction"]["parts"][0]["text"]
    request = seen[0]["contents"][0]["parts"][0]["text"]
    assert "나무라지 않는다" in system
    assert "- 12월 3일(수): 1시간 30분" in request
    assert "합계: 2시간, 공부한 날: 7일 중 2일" in request
    assert "그 전 7일의 합계: 3시간 20분" in request


def test_steps_are_read_and_tidied():
    text = '```json\n{"steps": ["1. 범위 확인하기", "- 개념 읽기", "개념 읽기", "예제 3개 풀기"]}\n```'

    assert parse_steps_json(text, "수학 3단원") == ["범위 확인하기", "개념 읽기", "예제 3개 풀기"]


@pytest.mark.parametrize("text", ["나눌 수 없어요", '{"steps": []}', '{"steps": ["수학 3단원"]}', '{"steps": "x"}'])
def test_unusable_steps_are_rejected(text):
    with pytest.raises(GenerationError):
        parse_steps_json(text, "수학 3단원")


def test_steps_are_limited_to_five():
    text = json.dumps({"steps": [f"단계 {i}" for i in range(9)]}, ensure_ascii=False)

    assert len(parse_steps_json(text, "큰 일")) == 5


class FakeBuddy:
    def __init__(self, fail: bool = False) -> None:
        self.fail = fail
        self.calls: list[tuple] = []

    def _maybe_fail(self):
        if self.fail:
            raise GenerationError("한도를 넘었어요.")

    def reply(self, name, profile, message, history, moment):
        self.calls.append(("reply", name, message, len(history), moment.phase))
        self._maybe_fail()
        return f"{message}라니, 힘내라냥."

    def finish_remark(self, name, profile, day):
        self.calls.append(("remark", name, day.today_minutes, tuple(day.done_tasks)))
        self._maybe_fail()
        return "오늘도 수고했다냥."

    def start_greeting(self, name, profile, day):
        self.calls.append(("start", name, day.yesterday_minutes, tuple(day.pending_tasks)))
        self._maybe_fail()
        return "오늘은 수학부터 하자냥."

    def week_review(self, name, profile, week):
        self.calls.append(("week", name, week.total_minutes, week.previous_minutes, week.active_days))
        self._maybe_fail()
        return "이번 주도 잘했다냥."

    def split_task(self, text):
        self.calls.append(("split", text))
        self._maybe_fail()
        return ["범위 확인하기", "개념 읽기"]


@pytest.fixture
def character_id(client, headers, png_bytes, logged_in):
    files = [("images", ("a.png", png_bytes(color=(245, 160, 74)), "image/png"))]
    data = {"name": "나비", "personality": "장난기 많음", "rights_confirmed": "true"}
    return client.post("/api/characters", data=data, files=files, headers=headers).json()["id"]


def test_talk_answers_in_character(client, headers, character_id, monkeypatch):
    buddy = FakeBuddy()
    monkeypatch.setattr(factory, "get_buddy", lambda: buddy)

    response = client.post(
        f"/api/characters/{character_id}/talk",
        json={"message": " 졸려 ", "history": [{"mine": True, "text": "안녕"}], "phase": "focus", "today_minutes": 30},
        headers=headers,
    )

    assert response.status_code == 200
    body = response.json()
    assert body["reply"] == "졸려라니, 힘내라냥."
    assert body["left"] == get_settings().daily_talk_limit - 1
    assert buddy.calls == [("reply", "나비", "졸려", 1, "focus")]


def test_talk_needs_login(client, headers, character_id, monkeypatch):
    monkeypatch.setattr(factory, "get_buddy", lambda: FakeBuddy())

    client.post("/api/auth/logout", headers=headers)
    response = client.post(f"/api/characters/{character_id}/talk", json={"message": "안녕"}, headers=headers)

    assert response.status_code == 401


def test_talk_is_unavailable_without_the_model(client, headers, character_id):
    response = client.post(f"/api/characters/{character_id}/talk", json={"message": "안녕"}, headers=headers)

    assert response.status_code == 503


def test_talk_stops_at_the_daily_limit(client, headers, character_id, monkeypatch):
    buddy = FakeBuddy()
    monkeypatch.setattr(factory, "get_buddy", lambda: buddy)
    monkeypatch.setattr(get_settings(), "daily_talk_limit", 2)

    codes = [
        client.post(f"/api/characters/{character_id}/talk", json={"message": "안녕"}, headers=headers).status_code
        for _ in range(3)
    ]

    assert codes == [200, 200, 429]
    assert len(buddy.calls) == 2


def test_talk_reports_a_model_failure(client, headers, character_id, monkeypatch):
    monkeypatch.setattr(factory, "get_buddy", lambda: FakeBuddy(fail=True))

    response = client.post(f"/api/characters/{character_id}/talk", json={"message": "안녕"}, headers=headers)

    assert response.status_code == 502
    assert response.json()["detail"] == "한도를 넘었어요."


@pytest.mark.parametrize("payload", [{"message": ""}, {"message": "가" * 201}, {"message": "안녕", "phase": "sleep"}])
def test_talk_rejects_bad_input(client, headers, character_id, monkeypatch, payload):
    monkeypatch.setattr(factory, "get_buddy", lambda: FakeBuddy())

    assert client.post(f"/api/characters/{character_id}/talk", json=payload, headers=headers).status_code == 422


def test_remark_is_written_for_the_day(client, headers, character_id, monkeypatch):
    buddy = FakeBuddy()
    monkeypatch.setattr(factory, "get_buddy", lambda: buddy)

    response = client.post(
        f"/api/characters/{character_id}/remark",
        json={"today_minutes": 50, "done_tasks": ["수학 3단원", "  "]},
        headers=headers,
    )

    assert response.json() == {"line": "오늘도 수고했다냥."}
    assert buddy.calls == [("remark", "나비", 50, ("수학 3단원",))]


def test_start_remark_is_written_from_the_pending_tasks(client, headers, character_id, monkeypatch):
    buddy = FakeBuddy()
    monkeypatch.setattr(factory, "get_buddy", lambda: buddy)

    response = client.post(
        f"/api/characters/{character_id}/remark",
        json={"kind": "start", "yesterday_minutes": 40, "pending_tasks": ["수학 3단원", " "]},
        headers=headers,
    )

    assert response.json() == {"line": "오늘은 수학부터 하자냥."}
    assert buddy.calls == [("start", "나비", 40, ("수학 3단원",))]


def test_remark_is_empty_when_the_model_cannot_be_used(client, headers, character_id, monkeypatch):
    # 모델이 연결돼 있지 않을 때
    assert client.post(f"/api/characters/{character_id}/remark", json={}, headers=headers).json() == {"line": None}

    # 모델이 실패할 때
    monkeypatch.setattr(factory, "get_buddy", lambda: FakeBuddy(fail=True))
    assert client.post(f"/api/characters/{character_id}/remark", json={}, headers=headers).json() == {"line": None}

    # 오늘 횟수를 다 썼을 때
    buddy = FakeBuddy()
    monkeypatch.setattr(factory, "get_buddy", lambda: buddy)
    monkeypatch.setattr(get_settings(), "daily_assist_limit", 1)
    assert client.post(f"/api/characters/{character_id}/remark", json={}, headers=headers).json() == {"line": None}
    assert buddy.calls == []


def test_split_returns_steps(client, headers, logged_in, monkeypatch):
    buddy = FakeBuddy()
    monkeypatch.setattr(factory, "get_buddy", lambda: buddy)

    response = client.post("/api/tasks/split", json={"text": " 수학 3단원 "}, headers=headers)

    assert response.json() == {"steps": ["범위 확인하기", "개념 읽기"]}
    assert buddy.calls == [("split", "수학 3단원")]


def test_split_errors_are_reported(client, headers, logged_in, monkeypatch):
    assert client.post("/api/tasks/split", json={"text": "수학 3단원"}, headers=headers).status_code == 503

    monkeypatch.setattr(factory, "get_buddy", lambda: FakeBuddy(fail=True))
    assert client.post("/api/tasks/split", json={"text": "수학 3단원"}, headers=headers).status_code == 502

    monkeypatch.setattr(factory, "get_buddy", lambda: FakeBuddy())
    monkeypatch.setattr(get_settings(), "daily_assist_limit", 0)
    assert client.post("/api/tasks/split", json={"text": "수학 3단원"}, headers=headers).status_code == 429


def test_me_tells_whether_the_assistant_is_connected(client, headers, logged_in, monkeypatch):
    assert client.get("/api/auth/me", headers=headers).json()["usage"]["assistant"] is False

    settings = get_settings()
    monkeypatch.setattr(settings, "analyzer", "gemini")
    monkeypatch.setattr(settings, "gemini_api_key", "test-key")
    assert client.get("/api/auth/me", headers=headers).json()["usage"]["assistant"] is True


def add_session(client, headers, character_id, minutes, days_ago=0):
    from datetime import UTC, datetime, timedelta

    end = datetime.now(UTC) - timedelta(days=days_ago, minutes=5)
    start = end - timedelta(minutes=minutes)
    body = {
        "character_id": character_id,
        "started_at": start.isoformat(),
        "ended_at": end.isoformat(),
        "focus_seconds": minutes * 60,
        "completed": True,
        "client_ref": f"{character_id}-{days_ago}-{minutes}",
    }
    assert client.post("/api/sessions", json=body, headers=headers).status_code in (200, 201)


def test_week_review_speaks_as_the_character_studied_with_most(client, headers, character_id, monkeypatch):
    buddy = FakeBuddy()
    monkeypatch.setattr(factory, "get_buddy", lambda: buddy)
    add_session(client, headers, "demo", 20)
    add_session(client, headers, character_id, 50, days_ago=1)
    add_session(client, headers, character_id, 30, days_ago=9)

    body = client.post("/api/stats/review", json={"tz": "Asia/Seoul"}, headers=headers).json()

    assert body == {"text": "이번 주도 잘했다냥.", "character_name": "나비"}
    assert buddy.calls == [("week", "나비", 70, 30, 2)]


def test_week_review_uses_the_default_character_without_own_ones(client, headers, logged_in, monkeypatch):
    buddy = FakeBuddy()
    monkeypatch.setattr(factory, "get_buddy", lambda: buddy)
    add_session(client, headers, "demo", 25)

    body = client.post("/api/stats/review", json={}, headers=headers).json()

    assert body["character_name"] == "귤이"
    assert buddy.calls[0][:3] == ("week", "귤이", 25)


def test_week_review_is_empty_without_records_or_the_model(client, headers, logged_in, monkeypatch):
    buddy = FakeBuddy()
    monkeypatch.setattr(factory, "get_buddy", lambda: buddy)
    # 기록이 없으면 모델을 부르지 않는다.
    assert client.post("/api/stats/review", json={}, headers=headers).json()["text"] is None
    assert buddy.calls == []

    add_session(client, headers, "demo", 25)
    monkeypatch.setattr(factory, "get_buddy", lambda: None)
    assert client.post("/api/stats/review", json={}, headers=headers).json()["text"] is None

    monkeypatch.setattr(factory, "get_buddy", lambda: FakeBuddy(fail=True))
    assert client.post("/api/stats/review", json={}, headers=headers).json()["text"] is None


def test_week_review_rejects_an_unknown_timezone(client, headers, logged_in):
    assert client.post("/api/stats/review", json={"tz": "Mars/Base"}, headers=headers).status_code == 400


def test_talk_stops_at_the_service_wide_limit(client, headers, character_id, monkeypatch):
    """모든 사용자를 합친 하루 한도를 넘으면 사람마다 남은 횟수가 있어도 멈춘다."""
    buddy = FakeBuddy()
    monkeypatch.setattr(factory, "get_buddy", lambda: buddy)
    monkeypatch.setattr(get_settings(), "service_daily_model_limit", 1)

    codes = [
        client.post(f"/api/characters/{character_id}/talk", json={"message": "안녕"}, headers=headers).status_code
        for _ in range(2)
    ]

    assert codes == [200, 429]
    assert len(buddy.calls) == 1
