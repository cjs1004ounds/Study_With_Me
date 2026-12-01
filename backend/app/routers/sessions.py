from collections import defaultdict
from datetime import UTC, date, datetime, timedelta
from typing import Annotated
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import select

from ..config import get_settings
from ..deps import ClientId, DbSession
from ..models import StudySession
from ..schemas import CharacterTotal, DailyTotal, StatsOut, StudySessionIn, StudySessionOut

router = APIRouter(prefix="/api", tags=["study"])


def _as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


@router.post("/sessions", response_model=StudySessionOut, status_code=status.HTTP_201_CREATED)
def create_session(payload: StudySessionIn, db: DbSession, client_id: ClientId):
    if payload.ended_at < payload.started_at:
        raise HTTPException(status_code=400, detail="끝난 시각이 시작 시각보다 빠릅니다.")

    if payload.client_ref:
        existing = db.scalar(
            select(StudySession).where(
                StudySession.owner_id == client_id, StudySession.client_ref == payload.client_ref
            )
        )
        if existing:
            return existing

    session = StudySession(
        owner_id=client_id,
        character_id=payload.character_id,
        started_at=_as_utc(payload.started_at),
        ended_at=_as_utc(payload.ended_at),
        focus_seconds=payload.focus_seconds,
        completed=payload.completed,
        client_ref=payload.client_ref,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return session


@router.get("/sessions", response_model=list[StudySessionOut])
def list_sessions(
    db: DbSession,
    client_id: ClientId,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
):
    return db.scalars(
        select(StudySession)
        .where(StudySession.owner_id == client_id)
        .order_by(StudySession.started_at.desc())
        .limit(limit)
    ).all()


def _streak(days_with_study: set[date], today: date) -> int:
    day = today if today in days_with_study else today - timedelta(days=1)
    streak = 0
    while day in days_with_study:
        streak += 1
        day -= timedelta(days=1)
    return streak


@router.get("/stats", response_model=StatsOut)
def get_stats(
    db: DbSession,
    client_id: ClientId,
    days: Annotated[int, Query(ge=1, le=90)] = 7,
    tz: Annotated[str | None, Query(description="IANA 시간대 (예: Asia/Seoul)")] = None,
):
    tz_name = tz or get_settings().default_timezone
    try:
        zone = ZoneInfo(tz_name)
    except (ZoneInfoNotFoundError, ValueError) as exc:
        raise HTTPException(status_code=400, detail="알 수 없는 시간대입니다.") from exc

    sessions = db.scalars(select(StudySession).where(StudySession.owner_id == client_id)).all()

    by_day: dict[date, int] = defaultdict(int)
    by_character: dict[str, int] = defaultdict(int)
    for session in sessions:
        local_day = _as_utc(session.started_at).astimezone(zone).date()
        by_day[local_day] += session.focus_seconds
        by_character[session.character_id] += session.focus_seconds

    today = datetime.now(zone).date()
    recent_days = [today - timedelta(days=offset) for offset in range(days - 1, -1, -1)]
    daily = [DailyTotal(date=day.isoformat(), focus_seconds=by_day.get(day, 0)) for day in recent_days]

    return StatsOut(
        timezone=tz_name,
        today_seconds=by_day.get(today, 0),
        total_seconds=sum(by_day.values()),
        session_count=len(sessions),
        streak_days=_streak({day for day, seconds in by_day.items() if seconds > 0}, today),
        daily=daily,
        by_character=[
            CharacterTotal(character_id=character_id, focus_seconds=seconds)
            for character_id, seconds in sorted(by_character.items(), key=lambda item: -item[1])
        ],
    )
