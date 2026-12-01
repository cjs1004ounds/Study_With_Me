import os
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
