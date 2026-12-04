import contextlib
import secrets
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Cookie, HTTPException, Query, Response, status
from fastapi.responses import RedirectResponse
from sqlalchemy import delete, or_, select, update
from sqlalchemy.orm import Session

from ..auth import (
    COOKIE_NAME,
    PROVIDERS,
    STATE_COOKIE,
    OAuthError,
    create_session,
    hash_password,
    revoke_session,
    user_for_profile,
    verify_password,
)
from ..config import get_settings
from ..deps import ClientId, CurrentUser, DbSession, RequiredUser, StorageDep
from ..generators import factory
from ..models import Block, Character, Cheer, Friendship, Presence, StudySession, User, UserProfile
from ..schemas import LoginIn, MeOut, ProviderOut, SignupIn, UsageOut, UserOut
from ..social import leave_all_rooms
from ..usage import (
    created_today,
    login_is_locked,
    next_reset_at,
    record_login_failure,
    videos_this_month,
    videos_this_week,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _videos_left(db: Session) -> int | None:
    settings = get_settings()
    if not settings.paid_generation or not settings.monthly_video_limit:
        return None
    return max(0, settings.monthly_video_limit - videos_this_month(db))


def _weekly_limit() -> int | None:
    settings = get_settings()
    return settings.weekly_video_limit if settings.paid_generation and settings.weekly_video_limit else None


def _my_videos_left(db: Session, user: User) -> int | None:
    limit = _weekly_limit()
    return None if limit is None else max(0, limit - videos_this_week(db, user))


def _me(db: Session, user: User | None) -> MeOut:
    settings = get_settings()
    providers = [ProviderOut(id=p.name, label=p.label) for p in PROVIDERS.values() if p.enabled(settings)]
    if user is None:
        return MeOut(user=None, providers=providers, usage=None)
    return MeOut(
        user=UserOut(
            id=user.id,
            display_name=user.display_name,
            email=user.email,
            providers=[account.provider for account in user.accounts],
        ),
        providers=providers,
        usage=UsageOut(
            daily_character_limit=settings.daily_character_limit,
            created_today=created_today(db, user),
            regenerate_limit=settings.regenerate_limit,
            resets_at=next_reset_at(),
            source_kind=settings.source_kind,
            videos_left=_videos_left(db),
            weekly_video_limit=_weekly_limit(),
            my_videos_left=_my_videos_left(db, user),
            assistant=factory.has_buddy(),
        ),
    )


def _set_session_cookie(response: Response, token: str, expires: datetime) -> None:
    response.set_cookie(
        COOKIE_NAME,
        token,
        expires=expires,
        httponly=True,
        samesite="lax",
        secure=get_settings().cookie_secure,
        path="/",
    )


def _safe_next(value: str | None) -> str:
    """로그인 뒤 돌아갈 경로. 다른 사이트로 보내지 않도록 우리 사이트 안의 경로만 허용한다."""
    if not value or not value.startswith("/") or value.startswith("//") or "\\" in value:
        return "/"
    return value


def claim_anonymous_data(db: Session, user: User, client_id: str) -> None:
    """로그인하기 전에 이 브라우저에서 쌓은 공부 기록과 캐릭터를 내 계정으로 옮긴다."""
    if client_id == "local":
        return
    owner = user.owner_key
    db.execute(update(Character).where(Character.owner_id == client_id).values(owner_id=owner))
    # 이미 계정에 있는 기록(같은 client_ref)은 옮기지 않고 지운다.
    existing = set(
        db.scalars(
            select(StudySession.client_ref).where(StudySession.owner_id == owner, StudySession.client_ref.is_not(None))
        )
    )
    if existing:
        db.execute(
            delete(StudySession).where(StudySession.owner_id == client_id, StudySession.client_ref.in_(existing))
        )
    db.execute(update(StudySession).where(StudySession.owner_id == client_id).values(owner_id=owner))
    db.commit()


@router.get("/me", response_model=MeOut)
def me(db: DbSession, user: CurrentUser):
    return _me(db, user)


@router.post("/signup", response_model=MeOut, status_code=status.HTTP_201_CREATED)
def signup(payload: SignupIn, response: Response, db: DbSession, client_id: ClientId):
    email = payload.email.strip().lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="이미 가입한 이메일이에요.")
    user = User(email=email, password_hash=hash_password(payload.password), display_name=payload.display_name.strip())
    db.add(user)
    db.commit()
    token, expires = create_session(db, user)
    _set_session_cookie(response, token, expires)
    claim_anonymous_data(db, user, client_id)
    return _me(db, user)


@router.post("/login", response_model=MeOut)
def login(payload: LoginIn, response: Response, db: DbSession, client_id: ClientId):
    user = db.scalar(select(User).where(User.email == payload.email.strip().lower()))
    # 비밀번호를 끝없이 넣어 보지 못하게, 한 계정에서 너무 많이 틀리면 잠깐 막는다.
    # 막힌 동안에는 맞는 비밀번호도 받지 않는다.
    if user is not None and login_is_locked(db, user):
        minutes = get_settings().login_fail_window_min
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"로그인을 너무 많이 시도했어요. {minutes}분쯤 뒤에 다시 해 주세요.",
        )
    if user is None or not verify_password(payload.password, user.password_hash):
        if user is not None:
            record_login_failure(db, user)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="이메일이나 비밀번호가 맞지 않아요.")
    token, expires = create_session(db, user)
    _set_session_cookie(response, token, expires)
    claim_anonymous_data(db, user, client_id)
    return _me(db, user)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(response: Response, db: DbSession, swm_session: Annotated[str | None, Cookie()] = None):
    revoke_session(db, swm_session)
    response.delete_cookie(COOKIE_NAME, path="/")


@router.post("/claim", response_model=MeOut)
def claim(db: DbSession, user: RequiredUser, client_id: ClientId):
    """카카오, 네이버로 로그인하고 돌아온 뒤 화면에서 호출한다."""
    claim_anonymous_data(db, user, client_id)
    return _me(db, user)


@router.delete("/account", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(response: Response, db: DbSession, user: RequiredUser, storage: StorageDep):
    """탈퇴: 계정과 캐릭터, 공부 기록, 업로드한 파일을 모두 지운다."""
    owner = user.owner_key
    characters = db.scalars(select(Character).where(Character.owner_id == owner)).all()
    keys = [asset.storage_key for character in characters for asset in character.assets]
    for character in characters:
        db.delete(character)
    db.execute(delete(StudySession).where(StudySession.owner_id == owner))
    # 친구 기능의 기록도 지운다. (PostgreSQL은 외래 키로도 지워지지만 SQLite는 아니다)
    db.execute(delete(Cheer).where(or_(Cheer.sender_id == user.id, Cheer.receiver_id == user.id)))
    db.execute(delete(Friendship).where(or_(Friendship.requester_id == user.id, Friendship.addressee_id == user.id)))
    db.execute(delete(Block).where(or_(Block.blocker_id == user.id, Block.blocked_id == user.id)))
    db.execute(delete(Presence).where(Presence.user_id == user.id))
    db.execute(delete(UserProfile).where(UserProfile.user_id == user.id))
    leave_all_rooms(db, user.id)
    db.delete(user)
    db.commit()
    for key in keys:
        with contextlib.suppress(Exception):
            storage.delete(key)
    response.delete_cookie(COOKIE_NAME, path="/")


@router.get("/{provider}/start", include_in_schema=False)
def oauth_start(provider: str, next: Annotated[str | None, Query()] = None):
    settings = get_settings()
    info = PROVIDERS.get(provider)
    if info is None or not info.enabled(settings):
        raise HTTPException(status_code=404, detail="사용할 수 없는 로그인 방식이에요.")
    state = secrets.token_urlsafe(16)
    redirect = RedirectResponse(info.authorize(settings, state), status_code=302)
    redirect.set_cookie(
        STATE_COOKIE,
        f"{state}|{_safe_next(next)}",
        max_age=600,
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
        path="/api/auth",
    )
    return redirect


@router.get("/{provider}/callback", include_in_schema=False)
def oauth_callback(
    provider: str,
    db: DbSession,
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
    swm_oauth_state: Annotated[str | None, Cookie()] = None,
):
    settings = get_settings()
    frontend = settings.frontend_url.rstrip("/")
    info = PROVIDERS.get(provider)

    def fail(reason: str) -> RedirectResponse:
        response = RedirectResponse(f"{frontend}/login?error={reason}", status_code=302)
        response.delete_cookie(STATE_COOKIE, path="/api/auth")
        return response

    if info is None or not info.enabled(settings):
        return fail("provider")
    if error or not code:
        return fail("cancelled")
    saved_state, _, next_path = (swm_oauth_state or "").partition("|")
    if not state or not saved_state or not secrets.compare_digest(state, saved_state):
        return fail("state")
    try:
        profile = info.fetch_profile(settings, code, state)
    except OAuthError:
        return fail("provider_error")

    user = user_for_profile(db, profile)
    token, expires = create_session(db, user)
    response = RedirectResponse(f"{frontend}{_safe_next(next_path)}", status_code=302)
    _set_session_cookie(response, token, expires)
    response.delete_cookie(STATE_COOKIE, path="/api/auth")
    return response
