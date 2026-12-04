"""이메일로 가입할 때 메일로 받은 인증 코드를 확인한다."""

from datetime import UTC, datetime, timedelta

import pytest

from app import mail
from app.config import get_settings
from tests.conftest import signup_code

EMAIL = "new@example.com"


def signup(client, code, email=EMAIL):
    body = {"email": email, "password": "pencil-1234", "display_name": "새내기", "code": code, "agree_terms": True}
    return client.post("/api/auth/signup", json=body)


def test_me_says_codes_are_needed(client):
    assert client.get("/api/auth/me").json()["email_signup"] == "code"


def test_signup_with_the_mailed_code(client):
    code = signup_code(client, EMAIL)
    sent = mail.outbox[-1]
    assert sent.to == EMAIL and "인증 코드" in sent.subject

    response = signup(client, code)
    assert response.status_code == 201
    assert response.json()["user"]["email"] == EMAIL


def test_signup_without_a_code_is_refused(client):
    assert signup(client, None).status_code == 400
    signup_code(client, EMAIL)
    assert signup(client, None).status_code == 400


def test_wrong_codes_run_out(client):
    code = signup_code(client, EMAIL)
    wrong = "000000" if code != "000000" else "111111"
    first = signup(client, wrong)
    assert first.status_code == 400 and "4번" in first.json()["detail"]
    for _ in range(4):
        signup(client, wrong)
    # 다섯 번 틀리면 맞는 코드도 받지 않는다.
    assert signup(client, code).status_code == 400


def test_expired_code(client):
    from app.db import SessionLocal
    from app.models import EmailCode

    code = signup_code(client, EMAIL)
    with SessionLocal() as db:
        for row in db.query(EmailCode).all():
            row.expires_at = datetime.now(UTC) - timedelta(minutes=1)
        db.commit()
    assert "다시 받아" in signup(client, code).json()["detail"]


def test_resend_waits_a_minute_and_code_works_once(client):
    code = signup_code(client, EMAIL)
    again = client.post("/api/auth/signup/code", json={"email": EMAIL})
    assert again.status_code == 429 and "1분" in again.json()["detail"]

    assert signup(client, code).status_code == 201
    client.post("/api/auth/logout")
    # 이미 가입한 주소에는 코드를 보내지 않는다.
    assert client.post("/api/auth/signup/code", json={"email": EMAIL}).status_code == 409


def test_code_for_another_email_does_not_work(client):
    code = signup_code(client, "other@example.com")
    assert signup(client, code).status_code == 400


def test_service_wide_mail_limit(client, monkeypatch):
    monkeypatch.setattr(get_settings(), "service_daily_mail_limit", 1)
    signup_code(client, EMAIL)
    blocked = client.post("/api/auth/signup/code", json={"email": "other@example.com"})
    assert blocked.status_code == 429


def test_mail_failure_does_not_leave_a_code(client, monkeypatch):
    def broken(*_args, **_kwargs):
        raise mail.MailError("인증 메일을 보내지 못했어요.")

    monkeypatch.setattr("app.routers.auth.send_mail", broken)
    response = client.post("/api/auth/signup/code", json={"email": EMAIL})
    assert response.status_code == 503
    monkeypatch.undo()
    # 실패한 요청은 1분 기다리기에 들어가지 않는다.
    assert client.post("/api/auth/signup/code", json={"email": EMAIL}).status_code == 200


@pytest.mark.parametrize(("backend", "required", "mode"), [("disabled", True, "off"), ("disabled", False, "open")])
def test_email_signup_modes(client, monkeypatch, backend, required, mode):
    monkeypatch.setattr(get_settings(), "mail_backend", backend)
    monkeypatch.setattr(get_settings(), "signup_email_code", required)
    assert client.get("/api/auth/me").json()["email_signup"] == mode
    response = signup(client, None)
    assert response.status_code == (503 if mode == "off" else 201)


def test_signup_needs_consent(client):
    code = signup_code(client, EMAIL)
    body = {"email": EMAIL, "password": "pencil-1234", "display_name": "새내기", "code": code}
    response = client.post("/api/auth/signup", json=body)
    assert response.status_code == 400 and "약관" in response.json()["detail"]
    # 동의하지 않은 요청은 코드를 쓰지 않는다.
    assert signup(client, code).status_code == 201


def test_signup_records_consent_time(client):
    from app.db import SessionLocal
    from app.models import User

    signup(client, signup_code(client, EMAIL))
    with SessionLocal() as db:
        assert db.query(User).filter_by(email=EMAIL).one().terms_agreed_at is not None
