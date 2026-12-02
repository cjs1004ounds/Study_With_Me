import pytest


def create_character(client, headers, png_bytes, **overrides):
    data = {"name": "귤이", "personality": "다정하고 차분함", "theme": "my-room", "rights_confirmed": "true"}
    data.update(overrides.pop("data", {}))
    files = overrides.pop("files", [("images", ("source.png", png_bytes(), "image/png"))])
    return client.post("/api/characters", data=data, files=files, headers=headers)


@pytest.fixture(autouse=True)
def _login_first(logged_in):
    """캐릭터는 로그인해야 만들 수 있다."""


def test_create_character(client, headers, png_bytes):
    response = create_character(client, headers, png_bytes)

    assert response.status_code == 201
    body = response.json()
    assert body["name"] == "귤이"
    assert body["status"] == "draft"
    assert [asset["type"] for asset in body["assets"]] == ["source"]
    source_id = body["assets"][0]["id"]
    assert body["poster_url"] == f"/api/assets/{source_id}/file"


def test_uploaded_file_is_served(client, headers, png_bytes):
    body = create_character(client, headers, png_bytes).json()
    response = client.get(body["assets"][0]["url"])
    assert response.status_code == 200
    assert response.headers["content-type"] == "image/png"


def test_rights_confirmation_is_required(client, headers, png_bytes):
    response = create_character(client, headers, png_bytes, data={"rights_confirmed": "false"})
    assert response.status_code == 400


def test_rejects_too_many_images(client, headers, png_bytes):
    files = [("images", (f"{i}.png", png_bytes(), "image/png")) for i in range(4)]
    response = create_character(client, headers, png_bytes, files=files)
    assert response.status_code == 400


def test_rejects_non_image_file(client, headers, png_bytes):
    files = [("images", ("note.txt", b"hello", "text/plain"))]
    response = create_character(client, headers, png_bytes, files=files)
    assert response.status_code == 400
    assert "이미지" in response.json()["detail"]


def _switch_user(client, signup):
    client.post("/api/auth/logout")
    signup(email="other@example.com", name="다른 사람")


def test_list_only_shows_own_characters(client, headers, png_bytes, signup):
    create_character(client, headers, png_bytes)
    _switch_user(client, signup)
    create_character(client, headers, png_bytes)

    response = client.get("/api/characters", headers=headers)
    assert len(response.json()) == 1


def test_other_user_cannot_read_character(client, headers, png_bytes, signup):
    character_id = create_character(client, headers, png_bytes).json()["id"]
    _switch_user(client, signup)

    response = client.get(f"/api/characters/{character_id}", headers=headers)
    assert response.status_code == 404


def test_update_character(client, headers, png_bytes):
    character_id = create_character(client, headers, png_bytes).json()["id"]

    response = client.patch(
        f"/api/characters/{character_id}", json={"name": " 새 이름 ", "theme": "library"}, headers=headers
    )
    assert response.status_code == 200
    assert response.json()["name"] == "새 이름"
    assert response.json()["theme"] == "library"


def test_delete_character_removes_files(client, headers, png_bytes):
    body = create_character(client, headers, png_bytes).json()
    path = f"/files/private/characters/{body['id']}/source-0.png"
    from app.storage import get_storage

    assert get_storage().path_for(path.removeprefix("/files/")).exists()

    assert client.delete(f"/api/characters/{body['id']}", headers=headers).status_code == 204
    assert client.get(f"/api/characters/{body['id']}", headers=headers).status_code == 404
    assert not get_storage().path_for(path.removeprefix("/files/")).exists()


def test_rejects_invalid_client_id(client):
    response = client.get("/api/sessions", headers={"X-Client-Id": "../../etc"})
    assert response.status_code == 400


def test_file_route_blocks_path_traversal(client):
    response = client.get("/files/../../app/config.py")
    assert response.status_code == 404


def test_uploaded_images_are_private(client, headers, png_bytes, signup):
    body = create_character(client, headers, png_bytes).json()
    source = next(asset for asset in body["assets"] if asset["type"] == "source")
    assert source["url"] == f"/api/assets/{source['id']}/file"

    mine = client.get(source["url"])
    assert mine.status_code == 200
    assert mine.headers["content-type"] == "image/png"
    assert "private" in mine.headers["cache-control"]

    # 저장소 주소로 바로 받을 수 없다.
    assert client.get(f"/files/private/characters/{body['id']}/source-0.png").status_code == 404

    # 다른 사람이나 로그인하지 않은 사람은 볼 수 없다.
    _switch_user(client, signup)
    assert client.get(source["url"]).status_code == 404
    client.post("/api/auth/logout")
    assert client.get(source["url"]).status_code == 401
