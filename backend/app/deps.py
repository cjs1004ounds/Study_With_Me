import re
from typing import Annotated

from fastapi import Cookie, Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

from .auth import COOKIE_NAME, user_from_token
from .db import get_db
from .models import User
from .storage import Storage, get_storage

_CLIENT_ID = re.compile(r"^[A-Za-z0-9_-]{8,64}$")


def get_client_id(x_client_id: Annotated[str | None, Header()] = None) -> str:
    """로그인하지 않은 사용자는 브라우저마다 만든 익명 id로 공부 기록을 구분한다."""
    if x_client_id is None:
        return "local"
    if not _CLIENT_ID.match(x_client_id):
        raise HTTPException(status_code=400, detail="클라이언트 id가 올바르지 않아요.")
    return x_client_id


DbSession = Annotated[Session, Depends(get_db)]
ClientId = Annotated[str, Depends(get_client_id)]
StorageDep = Annotated[Storage, Depends(get_storage)]


def get_current_user(db: DbSession, swm_session: Annotated[str | None, Cookie()] = None) -> User | None:
    return user_from_token(db, swm_session)


CurrentUser = Annotated[User | None, Depends(get_current_user)]


def require_user(user: CurrentUser) -> User:
    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="로그인이 필요해요.")
    return user


RequiredUser = Annotated[User, Depends(require_user)]


def get_owner_id(user: CurrentUser, client_id: ClientId) -> str:
    """로그인했으면 사용자 기준, 아니면 브라우저 익명 id 기준으로 데이터를 나눈다."""
    return user.owner_key if user else client_id


OwnerId = Annotated[str, Depends(get_owner_id)]

__all__ = ["COOKIE_NAME", "ClientId", "CurrentUser", "DbSession", "OwnerId", "RequiredUser", "StorageDep"]
