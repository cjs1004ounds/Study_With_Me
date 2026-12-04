from datetime import UTC, datetime, timedelta

import pytest

from tests.test_characters import create_character

PASSWORD = "pencil-1234"


@pytest.fixture
def users(client, signup):
    """두 사람(공부왕, 친구)을 만들고 친구 코드를 돌려준다. 마지막에 로그인한 사람은 공부왕이다."""
    codes = {}
    for email, name in (("friend@example.com", "친구"), ("study@example.com", "공부왕")):
        signup(email=email, name=name)
        codes[name] = client.get("/api/social/me").json()["friend_code"]
    return codes


def login(client, email):
    client.post("/api/auth/logout")
    response = client.post("/api/auth/login", json={"email": email, "password": PASSWORD})
    assert response.status_code == 200, response.text


def befriend(client, users):
    assert client.post("/api/friends/requests", json={"code": users["친구"]}).status_code == 201
    login(client, "friend@example.com")
    request_id = client.get("/api/friends").json()["incoming"][0]["id"]
    assert client.post(f"/api/friends/requests/{request_id}/accept").status_code == 204
    login(client, "study@example.com")


def test_social_me_makes_a_friend_code_once(client, users):
    first = client.get("/api/social/me").json()
    again = client.get("/api/social/me").json()
    assert len(first["friend_code"]) == 8
    assert first["friend_code"] == again["friend_code"]
    assert first["avatar"] is None
    assert first["share_today"] is True and first["share_status"] is True
    assert {preset["key"] for preset in first["cheer_presets"]} >= {"together", "water"}


def test_friend_features_need_login(client):
    assert client.get("/api/social/me").status_code == 401
    assert client.get("/api/friends").status_code == 401


def test_request_accept_and_list(client, users):
    lookup = client.get(f"/api/friends/code/{users['친구'].lower()}")
    assert lookup.status_code == 200
    assert lookup.json()["display_name"] == "친구"

    assert client.post("/api/friends/requests", json={"code": users["친구"]}).status_code == 201
    again = client.post("/api/friends/requests", json={"code": users["친구"]})
    assert again.status_code == 409
    assert client.get("/api/friends").json()["outgoing"][0]["user"]["display_name"] == "친구"

    login(client, "friend@example.com")
    assert client.get("/api/social/me").json()["incoming_requests"] == 1
    request_id = client.get("/api/friends").json()["incoming"][0]["id"]
    assert client.post(f"/api/friends/requests/{request_id}/accept").status_code == 204

    friends = client.get("/api/friends").json()
    assert [friend["display_name"] for friend in friends["friends"]] == ["공부왕"]
    assert friends["incoming"] == [] and friends["outgoing"] == []


def test_requests_both_ways_become_friends(client, users):
    login(client, "friend@example.com")
    client.post("/api/friends/requests", json={"code": users["공부왕"]})
    login(client, "study@example.com")
    response = client.post("/api/friends/requests", json={"code": users["친구"]})
    assert response.status_code == 200
    assert response.json() == {"status": "accepted"}
    assert len(client.get("/api/friends").json()["friends"]) == 1


def test_cannot_add_myself_or_unknown_code(client, users):
    assert client.post("/api/friends/requests", json={"code": users["공부왕"]}).status_code == 400
    assert client.post("/api/friends/requests", json={"code": "ZZZZZZZZ"}).status_code == 404


def test_decline_and_cancel(client, users):
    client.post("/api/friends/requests", json={"code": users["친구"]})
    request_id = client.get("/api/friends").json()["outgoing"][0]["id"]
    assert client.delete(f"/api/friends/requests/{request_id}").status_code == 204
    assert client.get("/api/friends").json()["outgoing"] == []

    client.post("/api/friends/requests", json={"code": users["친구"]})
    login(client, "friend@example.com")
    request_id = client.get("/api/friends").json()["incoming"][0]["id"]
    assert client.delete(f"/api/friends/requests/{request_id}").status_code == 204
    assert client.get("/api/friends").json()["incoming"] == []


def test_renewed_code_stops_old_links(client, users):
    login(client, "friend@example.com")
    new_code = client.post("/api/social/me/code").json()["friend_code"]
    assert new_code != users["친구"]
    login(client, "study@example.com")
    assert client.post("/api/friends/requests", json={"code": users["친구"]}).status_code == 404
    assert client.post("/api/friends/requests", json={"code": new_code}).status_code == 201


def test_block_removes_friend_and_stops_requests(client, users):
    befriend(client, users)
    friend_id = client.get("/api/friends").json()["friends"][0]["id"]
    assert client.post(f"/api/blocks/{friend_id}").status_code == 204
    assert client.get("/api/friends").json()["friends"] == []
    assert [user["display_name"] for user in client.get("/api/blocks").json()] == ["친구"]

    login(client, "friend@example.com")
    assert client.post("/api/friends/requests", json={"code": users["공부왕"]}).status_code == 404
    login(client, "study@example.com")
    assert client.delete(f"/api/blocks/{friend_id}").status_code == 204
    assert client.post("/api/friends/requests", json={"code": users["친구"]}).status_code == 201


def test_remove_friend(client, users):
    befriend(client, users)
    friend_id = client.get("/api/friends").json()["friends"][0]["id"]
    assert client.delete(f"/api/friends/{friend_id}").status_code == 204
    assert client.get("/api/friends").json()["friends"] == []
    assert client.delete(f"/api/friends/{friend_id}").status_code == 404


def test_cheer_once_a_day_and_count(client, users):
    befriend(client, users)
    friend_id = client.get("/api/friends").json()["friends"][0]["id"]
    assert client.post(f"/api/friends/{friend_id}/cheer", json={"message": "nope"}).status_code == 400
    assert client.post(f"/api/friends/{friend_id}/cheer", json={"message": "water"}).status_code == 201
    assert client.post(f"/api/friends/{friend_id}/cheer", json={}).status_code == 409
    assert client.get("/api/friends").json()["friends"][0]["cheered_today"] is True

    login(client, "friend@example.com")
    me = client.get("/api/social/me").json()
    assert me["cheers_received"] == 1 and me["unread_cheers"] == 1
    cheers = client.get("/api/cheers").json()
    assert cheers[0]["sender"]["display_name"] == "공부왕"
    assert cheers[0]["text"] == "물 한 잔 마시고 와"
    assert cheers[0]["created_at"].endswith("Z")
    assert client.post("/api/cheers/read").status_code == 204
    me = client.get("/api/social/me").json()
    assert me["cheers_received"] == 1 and me["unread_cheers"] == 0


def test_cannot_cheer_a_stranger(client, users):
    login(client, "friend@example.com")
    stranger = client.get("/api/social/me").json()["id"]
    login(client, "study@example.com")
    assert client.post(f"/api/friends/{stranger}/cheer", json={}).status_code == 404


def test_friend_sees_today_and_presence_unless_hidden(client, users, headers, monkeypatch):
    # 자정 바로 뒤에 돌려도 30분 전 기록이 오늘에 들어가도록 오늘의 시작을 하루 앞으로 당긴다.
    monkeypatch.setattr("app.social.today_start", lambda now=None: datetime.now(UTC) - timedelta(days=1))
    befriend(client, users)
    login(client, "friend@example.com")
    now = datetime.now(UTC)
    client.post(
        "/api/sessions",
        json={
            "character_id": "demo",
            "started_at": (now - timedelta(minutes=30)).isoformat(),
            "ended_at": (now - timedelta(minutes=5)).isoformat(),
            "focus_seconds": 1500,
            "completed": True,
        },
        headers=headers,
    )
    started = (now - timedelta(minutes=3)).isoformat()
    payload = {"state": "focus", "phase_started_at": started, "character_id": "demo", "goal_minutes": 120}
    assert client.put("/api/presence", json=payload).status_code == 204

    login(client, "study@example.com")
    friend = client.get("/api/friends").json()["friends"][0]
    assert friend["today_seconds"] == 1500
    assert friend["presence"]["state"] == "focus"
    assert friend["presence"]["goal_minutes"] == 120
    assert friend["presence"]["phase_started_at"] is not None

    login(client, "friend@example.com")
    client.put("/api/social/me", json={"share_today": False, "share_status": False})
    login(client, "study@example.com")
    friend = client.get("/api/friends").json()["friends"][0]
    assert friend["today_seconds"] is None
    assert friend["presence"] is None


def test_stale_presence_is_offline(client, users):
    from app.db import SessionLocal
    from app.models import Presence

    befriend(client, users)
    login(client, "friend@example.com")
    client.put("/api/presence", json={"state": "idle"})
    friend_id = client.get("/api/social/me").json()["id"]
    with SessionLocal() as db:
        db.get(Presence, friend_id).updated_at = datetime.now(UTC) - timedelta(minutes=10)
        db.commit()
    login(client, "study@example.com")
    assert client.get("/api/friends").json()["friends"][0]["presence"]["state"] == "offline"


def test_avatar_must_be_my_ready_character(client, users, headers, png_bytes):
    from app.db import SessionLocal
    from app.models import Character, CharacterStatus

    character_id = create_character(client, headers, png_bytes, data={"name": "마히루"}).json()["id"]
    response = client.put("/api/social/me", json={"avatar_character_id": character_id})
    assert response.status_code == 400

    with SessionLocal() as db:
        db.get(Character, character_id).status = CharacterStatus.READY
        db.commit()
    me = client.put("/api/social/me", json={"avatar_character_id": character_id, "display_name": " 새 이름 "}).json()
    assert me["avatar"]["name"] == "마히루"
    assert me["display_name"] == "새 이름"

    login(client, "friend@example.com")
    assert client.put("/api/social/me", json={"avatar_character_id": character_id}).status_code == 404

    login(client, "study@example.com")
    client.delete(f"/api/characters/{character_id}", headers=headers)
    assert client.get("/api/social/me").json()["avatar"] is None
    assert client.put("/api/social/me", json={"avatar_character_id": ""}).json()["avatar"] is None


def test_account_deletion_removes_friend_data(client, users):
    befriend(client, users)
    friend_id = client.get("/api/friends").json()["friends"][0]["id"]
    client.post(f"/api/friends/{friend_id}/cheer", json={})
    assert client.delete("/api/auth/account").status_code == 204

    login(client, "friend@example.com")
    assert client.get("/api/friends").json()["friends"] == []
    assert client.get("/api/social/me").json()["cheers_received"] == 0
