"""로그인 처리: 비밀번호 해시, 로그인 세션, 카카오와 네이버 로그인"""

import base64
import hashlib
import hmac
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from urllib.parse import urlencode

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import Settings, get_settings
from .models import AuthSession, OAuthAccount, User, utcnow

COOKIE_NAME = "swm_session"
STATE_COOKIE = "swm_oauth_state"

# ---------- 비밀번호 ----------

_SCRYPT_N, _SCRYPT_R, _SCRYPT_P = 2**14, 8, 1


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=_SCRYPT_N, r=_SCRYPT_R, p=_SCRYPT_P, dklen=32)
    encode = lambda value: base64.b64encode(value).decode()  # noqa: E731
    return f"scrypt${_SCRYPT_N}${_SCRYPT_R}${_SCRYPT_P}${encode(salt)}${encode(digest)}"


def verify_password(password: str, stored: str | None) -> bool:
    if not stored:
        return False
    try:
        algorithm, n, r, p, salt, digest = stored.split("$")
    except ValueError:
        return False
    if algorithm != "scrypt":
        return False
    expected = base64.b64decode(digest)
    actual = hashlib.scrypt(
        password.encode(), salt=base64.b64decode(salt), n=int(n), r=int(r), p=int(p), dklen=len(expected)
    )
    return hmac.compare_digest(actual, expected)


# ---------- 로그인 세션 ----------


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def create_session(db: Session, user: User) -> tuple[str, datetime]:
    token = secrets.token_urlsafe(32)
    expires = datetime.now(UTC) + timedelta(days=get_settings().session_days)
    db.add(AuthSession(token_hash=_hash_token(token), user_id=user.id, expires_at=expires))
    user.last_login_at = datetime.now(UTC)
    db.commit()
    return token, expires


def user_from_token(db: Session, token: str | None) -> User | None:
    if not token:
        return None
    session = db.get(AuthSession, _hash_token(token))
    if session is None:
        return None
    expires = session.expires_at if session.expires_at.tzinfo else session.expires_at.replace(tzinfo=UTC)
    if expires < datetime.now(UTC):
        db.delete(session)
        db.commit()
        return None
    return db.get(User, session.user_id)


def revoke_session(db: Session, token: str | None) -> None:
    if not token:
        return
    session = db.get(AuthSession, _hash_token(token))
    if session is not None:
        db.delete(session)
        db.commit()


# ---------- 카카오, 네이버 ----------


class OAuthError(Exception):
    pass


@dataclass(frozen=True)
class OAuthProfile:
    provider: str
    provider_user_id: str
    name: str
    email: str | None


@dataclass(frozen=True)
class Provider:
    name: str
    label: str
    authorize_url: str
    token_url: str
    profile_url: str

    def credentials(self, settings: Settings) -> tuple[str | None, str | None]:
        return getattr(settings, f"{self.name}_client_id"), getattr(settings, f"{self.name}_client_secret")

    def enabled(self, settings: Settings) -> bool:
        client_id, secret = self.credentials(settings)
        # 네이버는 client secret이 꼭 필요하고, 카카오는 선택이다.
        return bool(client_id) and (self.name != "naver" or bool(secret))

    def redirect_uri(self, settings: Settings) -> str:
        return f"{settings.public_base_url.rstrip('/')}/api/auth/{self.name}/callback"

    def authorize(self, settings: Settings, state: str) -> str:
        client_id, _ = self.credentials(settings)
        query = {
            "response_type": "code",
            "client_id": client_id,
            "redirect_uri": self.redirect_uri(settings),
            "state": state,
        }
        return f"{self.authorize_url}?{urlencode(query)}"

    def fetch_profile(self, settings: Settings, code: str, state: str) -> OAuthProfile:
        client_id, secret = self.credentials(settings)
        data = {
            "grant_type": "authorization_code",
            "client_id": client_id,
            "redirect_uri": self.redirect_uri(settings),
            "code": code,
            "state": state,
        }
        if secret:
            data["client_secret"] = secret
        try:
            with httpx.Client(timeout=10) as client:
                token_response = client.post(self.token_url, data=data)
                token_response.raise_for_status()
                access_token = token_response.json().get("access_token")
                if not access_token:
                    raise OAuthError("로그인 토큰을 받지 못했어요.")
                profile_response = client.get(self.profile_url, headers={"Authorization": f"Bearer {access_token}"})
                profile_response.raise_for_status()
                body = profile_response.json()
        except httpx.HTTPError as exc:
            raise OAuthError(f"{self.label} 서버와 통신하지 못했어요.") from exc
        return parse_profile(self.name, body)


PROVIDERS: dict[str, Provider] = {
    "kakao": Provider(
        name="kakao",
        label="카카오",
        authorize_url="https://kauth.kakao.com/oauth/authorize",
        token_url="https://kauth.kakao.com/oauth/token",
        profile_url="https://kapi.kakao.com/v2/user/me",
    ),
    "naver": Provider(
        name="naver",
        label="네이버",
        authorize_url="https://nid.naver.com/oauth2.0/authorize",
        token_url="https://nid.naver.com/oauth2.0/token",
        profile_url="https://openapi.naver.com/v1/nid/me",
    ),
}


def parse_profile(provider: str, body: dict) -> OAuthProfile:
    """카카오, 네이버가 돌려준 사용자 정보에서 필요한 값만 꺼낸다."""
    if provider == "kakao":
        account = body.get("kakao_account") or {}
        profile = account.get("profile") or {}
        user_id = body.get("id")
        name = profile.get("nickname") or (body.get("properties") or {}).get("nickname")
        email = account.get("email") if account.get("is_email_valid", True) else None
    elif provider == "naver":
        response = body.get("response") or {}
        user_id = response.get("id")
        name = response.get("nickname") or response.get("name")
        email = response.get("email")
    else:
        raise OAuthError("지원하지 않는 로그인 방식이에요.")
    if not user_id:
        raise OAuthError("사용자 정보를 받지 못했어요.")
    return OAuthProfile(provider=provider, provider_user_id=str(user_id), name=(name or "공부 친구")[:40], email=email)


def user_for_profile(db: Session, profile: OAuthProfile) -> User:
    """처음 로그인하면 사용자를 만들고, 다음부터는 같은 사용자로 로그인한다."""
    account = db.scalar(
        select(OAuthAccount).where(
            OAuthAccount.provider == profile.provider, OAuthAccount.provider_user_id == profile.provider_user_id
        )
    )
    if account is not None:
        return account.user
    # 이메일이 같아도 다른 로그인 방식의 계정과 자동으로 합치지 않는다. (다른 사람의 계정을 가로채는 걸 막기 위해)
    # 카카오, 네이버로 처음 시작할 때 로그인 화면에서 약관과 개인정보처리방침을 알린다.
    user = User(display_name=profile.name, terms_agreed_at=utcnow())
    user.accounts.append(OAuthAccount(provider=profile.provider, provider_user_id=profile.provider_user_id))
    db.add(user)
    db.commit()
    db.refresh(user)
    return user
