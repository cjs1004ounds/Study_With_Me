from urllib.parse import parse_qs, urlparse

import pytest

from app.auth import OAuthProfile, hash_password, parse_profile, verify_password


def test_password_hash_round_trip():
    stored = hash_password("pencil-1234")
    assert stored.startswith("scrypt$")
    assert verify_password("pencil-1234", stored)
    assert not verify_password("pencil-12345", stored)
    assert not verify_password("anything", None)


def test_signup_logs_in_and_shows_usage(client, signup):
    body = signup()
    assert body["user"]["display_name"] == "공부왕"
    assert body["usage"]["daily_character_limit"] == 50
    assert body["usage"]["created_today"] == 0

    me = client.get("/api/auth/me").json()
    assert me["user"]["email"] == "study@example.com"


def test_signup_rejects_duplicate_email(client, signup):
    signup()
    response = client.post(
        "/api/auth/signup",
        json={"email": "STUDY@example.com", "password": "another-pass", "display_name": "둘", "agree_terms": True},
    )
    assert response.status_code == 409


def test_signup_validates_input(client):
    response = client.post("/api/auth/signup", json={"email": "not-email", "password": "short", "display_name": ""})
    assert response.status_code == 422


def test_login_and_logout(client, signup):
    signup()
    client.post("/api/auth/logout")
    assert client.get("/api/auth/me").json()["user"] is None

    wrong = client.post("/api/auth/login", json={"email": "study@example.com", "password": "wrong-pass"})
    assert wrong.status_code == 401

    ok = client.post("/api/auth/login", json={"email": " Study@Example.com ", "password": "pencil-1234"})
    assert ok.status_code == 200
    assert ok.json()["user"]["display_name"] == "공부왕"


def login(client, email, password):
    return client.post("/api/auth/login", json={"email": email, "password": password})


def test_login_is_blocked_for_a_while_after_many_wrong_passwords(client, signup, monkeypatch):
    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "login_fail_limit", 3)
    signup()
    signup(email="other@example.com", name="다른 사람")
    client.post("/api/auth/logout")

    codes = [login(client, "study@example.com", "wrong-pass").status_code for _ in range(4)]
    assert codes == [401, 401, 401, 429]

    # 막힌 동안에는 맞는 비밀번호도 받지 않는다.
    blocked = login(client, "study@example.com", "pencil-1234")
    assert blocked.status_code == 429
    assert "15분" in blocked.json()["detail"]

    # 다른 계정은 영향을 받지 않는다.
    assert login(client, "other@example.com", "pencil-1234").status_code == 200


def test_login_opens_again_after_the_window(client, signup, monkeypatch):
    from datetime import UTC, datetime, timedelta

    from sqlalchemy import update

    from app.config import get_settings
    from app.db import SessionLocal
    from app.models import UsageEvent

    monkeypatch.setattr(get_settings(), "login_fail_limit", 2)
    signup()
    client.post("/api/auth/logout")
    for _ in range(2):
        login(client, "study@example.com", "wrong-pass")
    assert login(client, "study@example.com", "pencil-1234").status_code == 429

    # 틀린 기록이 정해 둔 시간보다 오래되면 다시 로그인할 수 있다.
    with SessionLocal() as db:
        db.execute(update(UsageEvent).values(created_at=datetime.now(UTC) - timedelta(minutes=16)))
        db.commit()
    assert login(client, "study@example.com", "pencil-1234").status_code == 200


def test_unknown_email_is_not_counted(client, headers, monkeypatch):
    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "login_fail_limit", 1)

    codes = [login(client, "nobody@example.com", "wrong-pass").status_code for _ in range(3)]

    assert codes == [401, 401, 401]


def test_characters_need_login(client, headers, png_bytes):
    assert client.get("/api/characters", headers=headers).json() == []
    response = client.post(
        "/api/characters",
        headers=headers,
        data={"name": "귤이", "rights_confirmed": "true"},
        files=[("images", ("a.png", png_bytes(), "image/png"))],
    )
    assert response.status_code == 401


def test_login_moves_anonymous_study_records(client, headers, signup):
    record = {
        "character_id": "demo",
        "started_at": "2026-12-01T01:00:00Z",
        "ended_at": "2026-12-01T01:25:00Z",
        "focus_seconds": 1500,
        "client_ref": "local-1",
    }
    client.post("/api/sessions", json=record, headers=headers)

    signup()
    # 다른 브라우저에서 보더라도 계정 기준으로 보인다.
    sessions = client.get("/api/sessions", headers={"X-Client-Id": "another-browser"}).json()
    assert [session["client_ref"] for session in sessions] == ["local-1"]


def _create(client, headers, png_bytes):
    return client.post(
        "/api/characters",
        headers=headers,
        data={"name": "귤이", "rights_confirmed": "true"},
        files=[("images", ("a.png", png_bytes(), "image/png"))],
    )


@pytest.fixture
def tight_limits(monkeypatch):
    from app.config import get_settings

    monkeypatch.setenv("DAILY_CHARACTER_LIMIT", "1")
    monkeypatch.setenv("REGENERATE_LIMIT", "1")
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def test_daily_character_limit(client, headers, png_bytes, signup, tight_limits):
    signup()
    first = _create(client, headers, png_bytes)
    assert first.status_code == 201
    # 지워도 오늘 쓴 횟수는 그대로다.
    client.delete(f"/api/characters/{first.json()['id']}")

    second = _create(client, headers, png_bytes)
    assert second.status_code == 429
    assert client.get("/api/auth/me").json()["usage"]["created_today"] == 1


def test_regenerate_limit(client, headers, png_bytes, signup, tight_limits):
    signup()
    character_id = _create(client, headers, png_bytes).json()["id"]
    client.post(f"/api/characters/{character_id}/generate")

    first = client.post(f"/api/characters/{character_id}/regenerate", json={"step": "analyze"})
    assert first.status_code == 200
    second = client.post(f"/api/characters/{character_id}/regenerate", json={"step": "analyze"})
    assert second.status_code == 429


def test_delete_account_removes_everything(client, headers, png_bytes, signup):
    signup()
    _create(client, headers, png_bytes)

    assert client.delete("/api/auth/account").status_code == 204
    assert client.get("/api/auth/me").json()["user"] is None
    login = client.post("/api/auth/login", json={"email": "study@example.com", "password": "pencil-1234"})
    assert login.status_code == 401


def test_parse_kakao_and_naver_profiles():
    kakao = parse_profile(
        "kakao",
        {"id": 123, "kakao_account": {"profile": {"nickname": "귤"}, "email": "a@b.c", "is_email_valid": True}},
    )
    assert kakao == OAuthProfile("kakao", "123", "귤", "a@b.c")

    naver = parse_profile("naver", {"response": {"id": "abc", "nickname": "책상", "email": "n@b.c"}})
    assert naver == OAuthProfile("naver", "abc", "책상", "n@b.c")


@pytest.fixture
def kakao_enabled(monkeypatch):
    from app.config import get_settings

    monkeypatch.setenv("KAKAO_CLIENT_ID", "kakao-test-key")
    monkeypatch.setenv("FRONTEND_URL", "http://web.test")
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def test_providers_are_listed_only_when_configured(client, kakao_enabled):
    providers = client.get("/api/auth/me").json()["providers"]
    assert providers == [{"id": "kakao", "label": "카카오"}]
    assert client.get("/api/auth/naver/start", follow_redirects=False).status_code == 404


def test_kakao_login_flow(client, kakao_enabled, monkeypatch):
    start = client.get("/api/auth/kakao/start?next=/stats", follow_redirects=False)
    assert start.status_code == 302
    query = parse_qs(urlparse(start.headers["location"]).query)
    assert query["client_id"] == ["kakao-test-key"]
    assert query["redirect_uri"][0].endswith("/api/auth/kakao/callback")
    state = query["state"][0]

    from app import auth

    monkeypatch.setattr(
        auth.Provider, "fetch_profile", lambda self, settings, code, state: OAuthProfile("kakao", "777", "귤이", None)
    )
    callback = client.get(f"/api/auth/kakao/callback?code=abc&state={state}", follow_redirects=False)
    assert callback.status_code == 302
    assert callback.headers["location"] == "http://web.test/stats"

    me = client.get("/api/auth/me").json()
    assert me["user"]["display_name"] == "귤이"
    assert me["user"]["providers"] == ["kakao"]

    # 같은 카카오 계정으로 다시 로그인하면 같은 사용자다.
    client.post("/api/auth/logout")
    start = client.get("/api/auth/kakao/start", follow_redirects=False)
    state = parse_qs(urlparse(start.headers["location"]).query)["state"][0]
    client.get(f"/api/auth/kakao/callback?code=abc&state={state}", follow_redirects=False)
    assert client.get("/api/auth/me").json()["user"]["id"] == me["user"]["id"]


def test_oauth_callback_rejects_wrong_state(client, kakao_enabled):
    client.get("/api/auth/kakao/start", follow_redirects=False)
    callback = client.get("/api/auth/kakao/callback?code=abc&state=forged", follow_redirects=False)
    assert callback.headers["location"] == "http://web.test/login?error=state"
    assert client.get("/api/auth/me").json()["user"] is None


def test_next_path_stays_on_site(client, kakao_enabled, monkeypatch):
    from app import auth

    monkeypatch.setattr(
        auth.Provider, "fetch_profile", lambda self, settings, code, state: OAuthProfile("kakao", "1", "a", None)
    )
    start = client.get("/api/auth/kakao/start?next=//evil.example", follow_redirects=False)
    state = parse_qs(urlparse(start.headers["location"]).query)["state"][0]
    callback = client.get(f"/api/auth/kakao/callback?code=abc&state={state}", follow_redirects=False)
    assert callback.headers["location"] == "http://web.test/"


def test_service_wide_character_limit(client, headers, png_bytes, signup, monkeypatch):
    """계정을 여러 개 만들어도 서비스 전체 하루 한도를 넘게 만들 수는 없다."""
    from app.config import get_settings

    monkeypatch.setenv("SERVICE_DAILY_CHARACTER_LIMIT", "1")
    get_settings.cache_clear()
    try:
        signup(email="first@example.com")
        assert _create(client, headers, png_bytes).status_code == 201
        client.post("/api/auth/logout")
        signup(email="second@example.com")
        blocked = _create(client, headers, png_bytes)
        assert blocked.status_code == 429
        assert "내일" in blocked.json()["detail"]
    finally:
        get_settings.cache_clear()
