import re
from typing import Annotated

from fastapi import Depends, Header, HTTPException
from sqlalchemy.orm import Session

from .db import get_db
from .storage import Storage, get_storage

_CLIENT_ID = re.compile(r"^[A-Za-z0-9_-]{8,64}$")


def get_client_id(x_client_id: Annotated[str | None, Header()] = None) -> str:
    """로그인 기능이 생기기 전까지는 브라우저마다 만든 익명 id로 데이터를 구분한다."""
    if x_client_id is None:
        return "local"
    if not _CLIENT_ID.match(x_client_id):
        raise HTTPException(status_code=400, detail="클라이언트 id가 올바르지 않아요.")
    return x_client_id


DbSession = Annotated[Session, Depends(get_db)]
ClientId = Annotated[str, Depends(get_client_id)]
StorageDep = Annotated[Storage, Depends(get_storage)]
