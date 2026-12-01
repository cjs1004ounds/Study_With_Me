import os
import tempfile
from io import BytesIO

import pytest

# 앱을 불러오기 전에 테스트 전용 설정을 먼저 넣는다.
_tmp = tempfile.mkdtemp(prefix="study-with-me-test-")
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp}/test.db"
os.environ["LOCAL_STORAGE_DIR"] = f"{_tmp}/files"
os.environ["STORAGE_BACKEND"] = "local"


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
