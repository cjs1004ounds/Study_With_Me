from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

SEOUL = ZoneInfo("Asia/Seoul")


def post_session(client, headers, started_at: datetime, minutes: int, **extra):
    payload = {
        "character_id": "demo",
        "started_at": started_at.isoformat(),
        "ended_at": (started_at + timedelta(minutes=minutes)).isoformat(),
        "focus_seconds": minutes * 60,
        "completed": True,
        **extra,
    }
    return client.post("/api/sessions", json=payload, headers=headers)


def test_create_and_list_sessions(client, headers):
    now = datetime.now(UTC)
    assert post_session(client, headers, now - timedelta(hours=2), 25).status_code == 201
    assert post_session(client, headers, now - timedelta(hours=1), 50).status_code == 201

    sessions = client.get("/api/sessions", headers=headers).json()
    assert [session["focus_seconds"] for session in sessions] == [50 * 60, 25 * 60]


def test_same_client_ref_is_saved_once(client, headers):
    now = datetime.now(UTC)
    first = post_session(client, headers, now, 25, client_ref="local-1").json()
    second = post_session(client, headers, now, 25, client_ref="local-1").json()

    assert first["id"] == second["id"]
    assert len(client.get("/api/sessions", headers=headers).json()) == 1


def test_rejects_end_before_start(client, headers):
    now = datetime.now(UTC)
    payload = {
        "character_id": "demo",
        "started_at": now.isoformat(),
        "ended_at": (now - timedelta(minutes=1)).isoformat(),
        "focus_seconds": 60,
    }
    assert client.post("/api/sessions", json=payload, headers=headers).status_code == 400


def test_stats_groups_by_local_day(client, headers):
    today = datetime.now(SEOUL).replace(hour=10, minute=0, second=0, microsecond=0)
    post_session(client, headers, today, 25)
    post_session(client, headers, today - timedelta(days=1), 50)
    post_session(client, headers, today - timedelta(days=2), 30)
    post_session(client, headers, today - timedelta(days=4), 10)

    stats = client.get("/api/stats", params={"days": 7, "tz": "Asia/Seoul"}, headers=headers).json()

    assert stats["today_seconds"] == 25 * 60
    assert stats["streak_days"] == 3
    assert stats["session_count"] == 4
    assert len(stats["daily"]) == 7
    assert stats["daily"][-1]["focus_seconds"] == 25 * 60
    assert stats["daily"][-2]["focus_seconds"] == 50 * 60
    assert stats["by_character"] == [{"character_id": "demo", "focus_seconds": 115 * 60}]


def test_stats_rejects_unknown_timezone(client, headers):
    assert client.get("/api/stats", params={"tz": "Mars/Base"}, headers=headers).status_code == 400


def test_session_times_are_returned_with_timezone(client, headers):
    post_session(client, headers, datetime(2026, 12, 2, 1, 0, tzinfo=UTC), 25)
    started_at = client.get("/api/sessions", headers=headers).json()[0]["started_at"]
    assert started_at.endswith("Z") or started_at.endswith("+00:00")
