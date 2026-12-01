import os
import tempfile

import pytest

# 앱을 불러오기 전에 테스트 전용 설정을 먼저 넣는다.
_tmp = tempfile.mkdtemp(prefix="study-with-me-test-")
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp}/test.db"


@pytest.fixture
def client():
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as test_client:
        yield test_client
