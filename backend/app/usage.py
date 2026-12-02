"""비용이 드는 생성 작업의 하루 횟수 제한"""

from datetime import UTC, datetime, time, timedelta
from zoneinfo import ZoneInfo

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .config import get_settings
from .models import UsageEvent, User

CREATE = "create"
REGENERATE = "regenerate"


def _today_start_utc() -> datetime:
    tz = ZoneInfo(get_settings().default_timezone)
    today = datetime.now(tz).date()
    return datetime.combine(today, time.min, tzinfo=tz).astimezone(UTC)


def created_today(db: Session, user: User) -> int:
    return db.scalar(
        select(func.count())
        .select_from(UsageEvent)
        .where(UsageEvent.user_id == user.id, UsageEvent.kind == CREATE, UsageEvent.created_at >= _today_start_utc())
    )


def regenerations(db: Session, user: User, character_id: str) -> int:
    return db.scalar(
        select(func.count())
        .select_from(UsageEvent)
        .where(UsageEvent.user_id == user.id, UsageEvent.kind == REGENERATE, UsageEvent.character_id == character_id)
    )


def next_reset_at() -> datetime:
    return _today_start_utc() + timedelta(days=1)


def use_creation(db: Session, user: User) -> None:
    limit = get_settings().daily_character_limit
    if created_today(db, user) >= limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"캐릭터는 하루에 {limit}개까지 만들 수 있어요. 내일 다시 만들어 주세요.",
        )
    db.add(UsageEvent(user_id=user.id, kind=CREATE))


def use_regeneration(db: Session, user: User, character_id: str) -> None:
    limit = get_settings().regenerate_limit
    if regenerations(db, user, character_id) >= limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"다시 만들기는 캐릭터마다 {limit}번까지 할 수 있어요.",
        )
    db.add(UsageEvent(user_id=user.id, kind=REGENERATE, character_id=character_id))
