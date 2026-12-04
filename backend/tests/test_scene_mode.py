"""돈이 드는 영상 생성기(fal)를 켰을 때의 업로드 규칙과 한 달 예산"""

import pytest

from app.config import get_settings
from app.generators.fake import FakeGenerator


@pytest.fixture(autouse=True)
def _scene_mode(monkeypatch, logged_in):
    settings = get_settings()
    monkeypatch.setattr(settings, "generator", "fal")
    monkeypatch.setattr(settings, "monthly_video_limit", 1)
    # 실제 외부 API 대신 작은 임시 영상을 만드는 생성기를 쓴다.
    stub = FakeGenerator(delay_sec=0, width=192, fps=4, seconds=1)
    monkeypatch.setattr("app.pipeline.runner.get_generator", lambda: stub)


def create(client, headers, png_bytes, name, sizes=((1280, 704),)):
    files = [("images", (f"scene-{i}.png", png_bytes(size=size), "image/png")) for i, size in enumerate(sizes)]
    data = {"name": name, "rights_confirmed": "true"}
    return client.post("/api/characters", data=data, files=files, headers=headers)


def make_loops(client, headers, character_id):
    client.post(f"/api/characters/{character_id}/generate", headers=headers)
    body = client.post(f"/api/characters/{character_id}/profile/confirm", headers=headers).json()
    figure = next(asset for asset in body["assets"] if asset["type"] == "figure")
    return client.post(f"/api/characters/{character_id}/figure", json={"asset_id": figure["id"]}, headers=headers)


def test_me_tells_the_client_to_ask_for_a_scene(client, headers):
    usage = client.get("/api/auth/me", headers=headers).json()["usage"]
    assert usage["source_kind"] == "scene"
    assert usage["videos_left"] == 1


def test_portrait_image_is_rejected(client, headers, png_bytes):
    response = create(client, headers, png_bytes, "세로", sizes=((640, 1496),))
    assert response.status_code == 400
    assert "가로로 긴" in response.json()["detail"]


def test_only_one_scene_image_is_accepted(client, headers, png_bytes):
    response = create(client, headers, png_bytes, "두 장", sizes=((1280, 704), (1280, 704)))
    assert response.status_code == 400
    assert "한 장" in response.json()["detail"]


def test_monthly_video_budget_is_enforced(client, headers, png_bytes):
    first = create(client, headers, png_bytes, "하나").json()["id"]
    response = make_loops(client, headers, first)
    assert response.status_code == 200 and response.json()["status"] == "review_loops"
    assert client.get("/api/auth/me", headers=headers).json()["usage"]["videos_left"] == 0

    # 예산을 넘으면 그림을 그리기 전에, 캐릭터를 만들 때부터 멈춘다.
    second = create(client, headers, png_bytes, "둘")
    assert second.status_code == 429
    assert "이번 달" in second.json()["detail"]


def test_budget_runs_out_while_a_character_waits(client, headers, png_bytes, monkeypatch):
    """캐릭터를 만든 뒤 영상을 만들기 전에 예산이 다 떨어지면, 영상 작업을 시작하지 않고 고르는 단계에 둔다."""
    monkeypatch.setattr(get_settings(), "monthly_video_limit", 2)
    first = create(client, headers, png_bytes, "하나").json()["id"]
    second = create(client, headers, png_bytes, "둘").json()["id"]
    monkeypatch.setattr(get_settings(), "monthly_video_limit", 1)
    assert make_loops(client, headers, first).status_code == 200

    response = make_loops(client, headers, second)
    assert response.status_code == 429
    assert client.get(f"/api/characters/{second}", headers=headers).json()["status"] == "pick_figure"


def test_weekly_video_limit_per_user(client, headers, png_bytes, monkeypatch):
    monkeypatch.setattr(get_settings(), "monthly_video_limit", 0)
    monkeypatch.setattr(get_settings(), "weekly_video_limit", 1)
    usage = client.get("/api/auth/me", headers=headers).json()["usage"]
    assert usage["weekly_video_limit"] == 1 and usage["my_videos_left"] == 1

    first = create(client, headers, png_bytes, "하나").json()["id"]
    assert make_loops(client, headers, first).status_code == 200
    assert client.get("/api/auth/me", headers=headers).json()["usage"]["my_videos_left"] == 0

    blocked = create(client, headers, png_bytes, "둘")
    assert blocked.status_code == 429
    assert "7일" in blocked.json()["detail"]


def test_free_generator_has_no_monthly_budget(client, headers, png_bytes, monkeypatch):
    monkeypatch.setattr(get_settings(), "generator", "fake")
    usage = client.get("/api/auth/me", headers=headers).json()["usage"]
    assert usage["source_kind"] == "character"
    assert usage["videos_left"] is None
    for name in ("하나", "둘"):
        character_id = create(client, headers, png_bytes, name, sizes=((320, 320),)).json()["id"]
        assert make_loops(client, headers, character_id).status_code == 200
