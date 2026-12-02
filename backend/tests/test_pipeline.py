import pytest

from app.generators.base import GenerationError


@pytest.fixture(autouse=True)
def _login_first(logged_in):
    """캐릭터는 로그인해야 만들 수 있다."""


@pytest.fixture
def character_id(client, headers, png_bytes):
    files = [("images", ("source.png", png_bytes(color=(245, 160, 74)), "image/png"))]
    data = {"name": "귤이", "personality": "다정함, 차분함", "rights_confirmed": "true"}
    return client.post("/api/characters", data=data, files=files, headers=headers).json()["id"]


def assets_of(body, asset_type):
    return [asset for asset in body["assets"] if asset["type"] == asset_type]


def test_full_generation_flow(client, headers, character_id):
    body = client.post(f"/api/characters/{character_id}/generate", headers=headers).json()
    assert body["status"] == "review_profile"
    assert body["profile"]["personality_keywords"] == ["다정함", "차분함"]
    assert body["profile"]["palette"]["primary"].startswith("#")

    profile = body["profile"]
    profile["lines"]["start"] = ["오늘은 수학부터 해 보자."]
    body = client.put(f"/api/characters/{character_id}/profile", json=profile, headers=headers).json()
    assert body["profile"]["lines"]["start"] == ["오늘은 수학부터 해 보자."]

    body = client.post(f"/api/characters/{character_id}/profile/confirm", headers=headers).json()
    assert body["status"] == "pick_figure"
    figures = assets_of(body, "figure")
    assert len(figures) == 2

    body = client.post(
        f"/api/characters/{character_id}/figure", json={"asset_id": figures[1]["id"]}, headers=headers
    ).json()
    assert body["status"] == "review_loops"
    assert {asset["content_type"] for asset in assets_of(body, "study_loop")} == {"video/webm", "video/mp4"}
    assert {asset["content_type"] for asset in assets_of(body, "break_loop")} == {"video/webm", "video/mp4"}
    assert body["icon_url"] and body["poster_url"].endswith("poster.jpg")
    # 생성 결과는 공개 구역에 저장된다.
    assert all("/files/public/" in asset["url"] for asset in body["assets"] if asset["type"] != "source")
    cutouts = assets_of(body, "cutout")
    assert len(cutouts) == 1 and cutouts[0]["content_type"] == "image/png"
    assert cutouts[0]["meta"]["style"] == "blob"
    assert cutouts[0]["meta"]["palette"]["body"].startswith("#")

    body = client.post(f"/api/characters/{character_id}/approve", headers=headers).json()
    assert body["status"] == "ready"
    listed = client.get("/api/characters", headers=headers).json()
    assert listed[0]["cutout"]["meta"]["style"] == "blob"
    assert [job["status"] for job in body["jobs"]] == ["done", "done", "done"]


def test_regenerate_loops_keeps_chosen_figure(client, headers, character_id):
    client.post(f"/api/characters/{character_id}/generate", headers=headers)
    body = client.post(f"/api/characters/{character_id}/profile/confirm", headers=headers).json()
    figure_id = assets_of(body, "figure")[0]["id"]
    body = client.post(f"/api/characters/{character_id}/figure", json={"asset_id": figure_id}, headers=headers).json()
    old_loops = {asset["id"] for asset in assets_of(body, "study_loop")}

    body = client.post(f"/api/characters/{character_id}/regenerate", json={"step": "loops"}, headers=headers).json()

    assert body["status"] == "review_loops"
    assert old_loops.isdisjoint({asset["id"] for asset in assets_of(body, "study_loop")})
    assert len(assets_of(body, "cutout")) == 1
    assert [asset["id"] for asset in assets_of(body, "figure") if asset["selected"]] == [figure_id]


def test_cannot_skip_steps(client, headers, character_id):
    response = client.post(f"/api/characters/{character_id}/profile/confirm", headers=headers)
    assert response.status_code == 409

    response = client.post(f"/api/characters/{character_id}/approve", headers=headers)
    assert response.status_code == 409


def test_failed_job_can_be_retried(client, headers, character_id, monkeypatch):
    from app.pipeline import runner

    class BrokenAnalyzer:
        def analyze(self, *_):
            raise GenerationError("분석 서버가 응답하지 않아요.")

    monkeypatch.setattr(runner, "get_analyzer", lambda: BrokenAnalyzer())
    body = client.post(f"/api/characters/{character_id}/generate", headers=headers).json()
    assert body["status"] == "failed"
    assert body["error"] == "분석 서버가 응답하지 않아요."

    monkeypatch.undo()
    body = client.post(f"/api/characters/{character_id}/retry", headers=headers).json()
    assert body["status"] == "review_profile"
    assert body["error"] is None


def test_unexpected_error_hides_details(client, headers, character_id, monkeypatch):
    from app.pipeline import runner

    class Crashing:
        def analyze(self, *_):
            raise RuntimeError("secret internal path /srv/models")

    monkeypatch.setattr(runner, "get_analyzer", lambda: Crashing())
    body = client.post(f"/api/characters/{character_id}/generate", headers=headers).json()
    assert body["status"] == "failed"
    assert "secret" not in body["error"]


def test_invalid_profile_is_rejected(client, headers, character_id):
    body = client.post(f"/api/characters/{character_id}/generate", headers=headers).json()
    profile = body["profile"]
    profile["palette"]["primary"] = "orange"
    response = client.put(f"/api/characters/{character_id}/profile", json=profile, headers=headers)
    assert response.status_code == 422


def test_suggest_lines_for_a_speech_style(client, headers, character_id):
    response = client.post(
        f"/api/characters/{character_id}/profile/lines", json={"speech_style": "차분한 존댓말"}, headers=headers
    )

    assert response.status_code == 200
    body = response.json()
    assert body["speech_style"] == "차분한 존댓말"
    assert body["lines"]["start"][0] == "천천히 시작해 봐요."
    assert len(body["lines"]["task_done"]) == 3


def test_profile_can_be_edited_after_the_character_is_ready(client, headers, character_id):
    client.post(f"/api/characters/{character_id}/generate", headers=headers)
    body = client.post(f"/api/characters/{character_id}/profile/confirm", headers=headers).json()
    figure_id = assets_of(body, "figure")[0]["id"]
    client.post(f"/api/characters/{character_id}/figure", json={"asset_id": figure_id}, headers=headers)
    body = client.post(f"/api/characters/{character_id}/approve", headers=headers).json()
    assert body["status"] == "ready"

    profile = body["profile"]
    profile["speech_style"] = "다정한 존댓말"
    profile["lines"]["task_done"] = ["하나 끝냈네요. 잘했어요."]
    body = client.put(f"/api/characters/{character_id}/profile", json=profile, headers=headers).json()

    assert body["status"] == "ready"
    assert body["profile"]["lines"]["task_done"] == ["하나 끝냈네요. 잘했어요."]
