from datetime import UTC, datetime, timedelta

import pytest

PASSWORD = "pencil-1234"
PEOPLE = [
    ("host@example.com", "방장"),
    ("one@example.com", "하나"),
    ("two@example.com", "둘"),
    ("three@example.com", "셋"),
    ("four@example.com", "넷"),
]


@pytest.fixture
def people(client, signup):
    """다섯 명을 만든다. 마지막에 로그인한 사람은 방장이다."""
    for email, name in reversed(PEOPLE):
        signup(email=email, name=name)
    return {name: email for email, name in PEOPLE}


def login(client, email):
    client.post("/api/auth/logout")
    response = client.post("/api/auth/login", json={"email": email, "password": PASSWORD})
    assert response.status_code == 200, response.text


def make_room(client, name="새벽 공부방"):
    response = client.post("/api/rooms", json={"name": name})
    assert response.status_code == 201, response.text
    return response.json()


def join(client, people, who, token):
    login(client, people[who])
    return client.post(f"/api/rooms/join/{token}")


def approve(client, people, room_id, who):
    login(client, people["방장"])
    user_id = next(
        item["user"]["id"]
        for item in client.get(f"/api/rooms/{room_id}").json()["requests"]
        if item["user"]["display_name"] == who
    )
    response = client.post(f"/api/rooms/{room_id}/members/{user_id}/approve")
    assert response.status_code == 200, response.text
    return user_id


def test_rooms_need_login(client):
    assert client.get("/api/rooms").status_code == 401
    assert client.post("/api/rooms", json={"name": "방"}).status_code == 401


def test_create_room_makes_host_and_invite(client, people):
    room = make_room(client)
    assert room["my_status"] == "member"
    assert [member["user"]["display_name"] for member in room["members"]] == ["방장"]
    assert room["members"][0]["is_host"] is True
    assert room["invite"]["token"]
    assert room["size"] == 4


def test_join_needs_host_approval(client, people):
    room = make_room(client)
    token = room["invite"]["token"]

    preview = join(client, people, "하나", token)
    assert preview.status_code == 200
    assert preview.json()["my_status"] == "pending"
    # 수락 전에는 방 안을 볼 수 없다.
    inside = client.get(f"/api/rooms/{room['id']}").json()
    assert inside["my_status"] == "pending" and inside["members"] == []
    assert client.get("/api/rooms").json()[0]["my_status"] == "pending"

    approve(client, people, room["id"], "하나")
    login(client, people["하나"])
    inside = client.get(f"/api/rooms/{room['id']}").json()
    assert inside["my_status"] == "member"
    assert {member["user"]["display_name"] for member in inside["members"]} == {"방장", "하나"}
    # 방장이 아니면 신청 목록과 초대 링크가 보이지 않는다.
    assert inside["requests"] == [] and inside["invite"] is None


def test_strangers_cannot_see_a_room(client, people):
    room = make_room(client)
    login(client, people["하나"])
    assert client.get(f"/api/rooms/{room['id']}").status_code == 404


def test_room_is_full_at_four(client, people):
    room = make_room(client)
    token = room["invite"]["token"]
    for who in ("하나", "둘", "셋"):
        join(client, people, who, token)
        approve(client, people, room["id"], who)
    full = join(client, people, "넷", token)
    assert full.status_code == 409


def test_only_host_can_manage(client, people):
    room = make_room(client)
    join(client, people, "하나", room["invite"]["token"])
    approve(client, people, room["id"], "하나")
    login(client, people["하나"])
    assert client.post(f"/api/rooms/{room['id']}/invite").status_code == 403
    assert client.delete(f"/api/rooms/{room['id']}").status_code == 403


def test_renewed_or_closed_invite_stops_old_link(client, people):
    room = make_room(client)
    old = room["invite"]["token"]
    renewed = client.post(f"/api/rooms/{room['id']}/invite").json()["invite"]["token"]
    assert renewed != old
    assert join(client, people, "하나", old).status_code == 404
    assert join(client, people, "하나", renewed).status_code == 200

    login(client, people["방장"])
    assert client.delete(f"/api/rooms/{room['id']}/invite").json()["invite"] is None
    assert join(client, people, "둘", renewed).status_code == 404


def test_expired_invite(client, people):
    from app.db import SessionLocal
    from app.models import StudyRoom

    room = make_room(client)
    with SessionLocal() as db:
        db.get(StudyRoom, room["id"]).invite_expires_at = datetime.now(UTC) - timedelta(minutes=1)
        db.commit()
    assert join(client, people, "하나", room["invite"]["token"]).status_code == 404


def test_decline_kick_and_leave(client, people):
    room = make_room(client)
    token = room["invite"]["token"]
    join(client, people, "하나", token)
    join(client, people, "둘", token)
    one_id = approve(client, people, room["id"], "하나")

    two_id = next(item["user"]["id"] for item in client.get(f"/api/rooms/{room['id']}").json()["requests"])
    declined = client.delete(f"/api/rooms/{room['id']}/members/{two_id}").json()
    assert declined["requests"] == []

    kicked = client.delete(f"/api/rooms/{room['id']}/members/{one_id}").json()
    assert [member["user"]["display_name"] for member in kicked["members"]] == ["방장"]
    login(client, people["하나"])
    assert client.get(f"/api/rooms/{room['id']}").status_code == 404


def test_host_leaving_hands_over_then_room_closes(client, people):
    room = make_room(client)
    join(client, people, "하나", room["invite"]["token"])
    one_id = approve(client, people, room["id"], "하나")

    assert client.post(f"/api/rooms/{room['id']}/leave").status_code == 204
    login(client, people["하나"])
    inside = client.get(f"/api/rooms/{room['id']}").json()
    assert inside["host_id"] == one_id
    assert inside["invite"] is not None or inside["requests"] == []

    assert client.post(f"/api/rooms/{room['id']}/leave").status_code == 204
    assert client.get("/api/rooms").json() == []
    login(client, people["방장"])
    assert client.get(f"/api/rooms/{room['id']}").status_code == 404


def test_members_see_each_others_state_even_when_hidden_from_friends(client, people):
    room = make_room(client)
    join(client, people, "하나", room["invite"]["token"])
    approve(client, people, room["id"], "하나")

    login(client, people["하나"])
    client.put("/api/social/me", json={"share_status": False, "share_today": False})
    started = (datetime.now(UTC) - timedelta(minutes=5)).isoformat()
    client.put("/api/presence", json={"state": "focus", "phase_started_at": started, "character_id": "demo"})

    login(client, people["방장"])
    inside = client.get(f"/api/rooms/{room['id']}").json()
    one = next(member for member in inside["members"] if member["user"]["display_name"] == "하나")
    assert one["presence"]["state"] == "focus"
    assert one["today_seconds"] is None
    assert client.get("/api/rooms").json()[0]["studying"] == 1


def test_blocked_host_link_is_hidden(client, people):
    room = make_room(client)
    host_id = room["host_id"]
    login(client, people["하나"])
    client.post(f"/api/blocks/{host_id}")
    assert client.get(f"/api/rooms/join/{room['invite']['token']}").status_code == 404


def test_room_limit_per_person(client, people):
    for index in range(5):
        make_room(client, f"방 {index}")
    assert client.post("/api/rooms", json={"name": "여섯째"}).status_code == 400


def test_host_account_deletion_hands_over_room(client, people):
    room = make_room(client)
    join(client, people, "하나", room["invite"]["token"])
    one_id = approve(client, people, room["id"], "하나")
    assert client.delete("/api/auth/account").status_code == 204

    login(client, people["하나"])
    inside = client.get(f"/api/rooms/{room['id']}").json()
    assert inside["host_id"] == one_id
    assert [member["user"]["display_name"] for member in inside["members"]] == ["하나"]
