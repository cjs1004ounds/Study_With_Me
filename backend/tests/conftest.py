import os
import re
import tempfile
from io import BytesIO

import pytest

# 앱을 불러오기 전에 테스트 전용 설정을 먼저 넣는다.
_tmp = tempfile.mkdtemp(prefix="study-with-me-test-")
# TEST_DATABASE_URL을 주면 PostgreSQL 같은 실제 DB로도 테스트할 수 있다.
os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL", f"sqlite:///{_tmp}/test.db")
os.environ["LOCAL_STORAGE_DIR"] = f"{_tmp}/files"
os.environ["STORAGE_BACKEND"] = "local"
# 생성 작업은 요청 안에서 바로 실행하고, 가짜 생성기는 작고 짧게 만든다.
os.environ["QUEUE_BACKEND"] = "inline"
os.environ["GENERATOR"] = "fake"
os.environ["ANALYZER"] = "heuristic"
os.environ["FAKE_DELAY_SEC"] = "0"
os.environ["FAKE_WIDTH"] = "192"
os.environ["FAKE_FPS"] = "4"
os.environ["FAKE_SECONDS"] = "1"
os.environ["FIGURE_CANDIDATES"] = "2"
# 제한 자체를 확인하는 테스트 말고는 횟수 제한에 걸리지 않게 넉넉히 둔다.
os.environ["DAILY_CHARACTER_LIMIT"] = "50"
os.environ["REGENERATE_LIMIT"] = "50"


@pytest.fixture
def client():
    from fastapi.testclient import TestClient

    from app.db import Base, engine
    from app.main import app

    with TestClient(app) as test_client:
        yield test_client

    Base.metadata.drop_all(engine)


@pytest.fixture
def png_bytes():
    from PIL import Image

    def make(color=(245, 160, 74), size=(320, 320)) -> bytes:
        buffer = BytesIO()
        Image.new("RGB", size, color).save(buffer, format="PNG")
        return buffer.getvalue()

    return make


@pytest.fixture
def headers():
    return {"X-Client-Id": "test-client-0001"}


@pytest.fixture
def signup(client, headers):
    """이메일로 가입해서 로그인한 상태를 만든다. TestClient가 쿠키를 기억한다."""

    def make(email="study@example.com", password="pencil-1234", name="공부왕"):
        code = signup_code(client, email)
        response = client.post(
            "/api/auth/signup",
            json={"email": email, "password": password, "display_name": name, "code": code, "agree_terms": True},
            headers=headers,
        )
        assert response.status_code == 201, response.text
        return response.json()

    return make


def signup_code(client, email):
    """가입 인증 코드를 받아서 메일(테스트에서는 outbox)에서 꺼낸다."""
    from app import mail

    response = client.post("/api/auth/signup/code", json={"email": email})
    assert response.status_code == 200, response.text
    sent = next(item for item in reversed(mail.outbox) if item.to == email.strip().lower())
    return re.search(r"\d{6}", sent.text).group()


@pytest.fixture
def logged_in(signup):
    return signup()
