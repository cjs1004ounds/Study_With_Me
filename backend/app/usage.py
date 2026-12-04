"""비용이 드는 생성 작업의 횟수 제한"""

from datetime import UTC, datetime, time, timedelta
from zoneinfo import ZoneInfo

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .config import get_settings
from .models import UsageEvent, User

CREATE = "create"
REGENERATE = "regenerate"
VIDEO = "video"
LINES = "lines"
TALK = "talk"
ASSIST = "assist"
LOGIN_FAIL = "login_fail"


def _today_start_utc() -> datetime:
    tz = ZoneInfo(get_settings().default_timezone)
    today = datetime.now(tz).date()
    return datetime.combine(today, time.min, tzinfo=tz).astimezone(UTC)


def _month_start_utc() -> datetime:
    tz = ZoneInfo(get_settings().default_timezone)
    first = datetime.now(tz).date().replace(day=1)
    return datetime.combine(first, time.min, tzinfo=tz).astimezone(UTC)


def videos_this_month(db: Session) -> int:
    """이번 달에 모든 사용자가 만든 영상 묶음 수"""
    return db.scalar(
        select(func.count())
        .select_from(UsageEvent)
        .where(UsageEvent.kind == VIDEO, UsageEvent.created_at >= _month_start_utc())
    )


def videos_this_week(db: Session, user: User) -> int:
    """이 사용자가 최근 7일 동안 만든 영상 묶음 수"""
    since = datetime.now(UTC) - timedelta(days=7)
    return db.scalar(
        select(func.count())
        .select_from(UsageEvent)
        .where(UsageEvent.user_id == user.id, UsageEvent.kind == VIDEO, UsageEvent.created_at >= since)
    )


def video_blocked(db: Session, user: User) -> str | None:
    """지금 영상을 만들 수 없으면 그 이유를, 만들 수 있으면 None을 돌려준다."""
    settings = get_settings()
    if not settings.paid_generation:
        return None
    if settings.monthly_video_limit and videos_this_month(db) >= settings.monthly_video_limit:
        return "이번 달에 만들 수 있는 영상을 모두 만들었어요. 다음 달에 다시 만들어 주세요."
    if settings.weekly_video_limit and videos_this_week(db, user) >= settings.weekly_video_limit:
        return f"영상은 7일 동안 {settings.weekly_video_limit}번까지 만들 수 있어요. 며칠 뒤에 다시 만들어 주세요."
    return None


def check_video_left(db: Session, user: User) -> None:
    """영상을 더 만들 수 없으면 429로 멈춘다. 캐릭터를 만들기 전에도 확인해서 그림 비용을 아낀다."""
    reason = video_blocked(db, user)
    if reason:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=reason)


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


def used_today(db: Session, user: User, kind: str) -> int:
    return db.scalar(
        select(func.count())
        .select_from(UsageEvent)
        .where(UsageEvent.user_id == user.id, UsageEvent.kind == kind, UsageEvent.created_at >= _today_start_utc())
    )


# 글 모델을 부르는 작업. 서비스 전체 하루 한도를 같이 센다.
MODEL_KINDS = (LINES, TALK, ASSIST)


def service_used_today(db: Session, kinds: tuple[str, ...]) -> int:
    """오늘 모든 사용자가 쓴 횟수"""
    return db.scalar(
        select(func.count())
        .select_from(UsageEvent)
        .where(UsageEvent.kind.in_(kinds), UsageEvent.created_at >= _today_start_utc())
    )


def use_daily(db: Session, user: User, kind: str, limit: int, character_id: str | None = None) -> bool:
    """오늘 횟수가 남아 있으면 기록하고 True. 다 썼으면 False."""
    if used_today(db, user, kind) >= limit:
        return False
    service_limit = get_settings().service_daily_model_limit
    if kind in MODEL_KINDS and service_limit and service_used_today(db, MODEL_KINDS) >= service_limit:
        return False
    db.add(UsageEvent(user_id=user.id, kind=kind, character_id=character_id))
    db.commit()
    return True


def use_line_rewrite(db: Session, user: User, character_id: str) -> bool:
    """모델로 대사를 다시 써도 되면 기록하고 True. 오늘 횟수를 다 썼으면 False."""
    return use_daily(db, user, LINES, get_settings().daily_line_rewrite_limit, character_id)


def use_talk(db: Session, user: User, character_id: str) -> bool:
    return use_daily(db, user, TALK, get_settings().daily_talk_limit, character_id)


def talks_left(db: Session, user: User) -> int:
    return max(0, get_settings().daily_talk_limit - used_today(db, user, TALK))


def use_assist(db: Session, user: User, character_id: str | None = None) -> bool:
    return use_daily(db, user, ASSIST, get_settings().daily_assist_limit, character_id)


def login_is_locked(db: Session, user: User) -> bool:
    """최근에 비밀번호를 너무 많이 틀렸으면 True"""
    settings = get_settings()
    since = datetime.now(UTC) - timedelta(minutes=settings.login_fail_window_min)
    failures = db.scalar(
        select(func.count())
        .select_from(UsageEvent)
        .where(UsageEvent.user_id == user.id, UsageEvent.kind == LOGIN_FAIL, UsageEvent.created_at >= since)
    )
    return failures >= settings.login_fail_limit


def record_login_failure(db: Session, user: User) -> None:
    db.add(UsageEvent(user_id=user.id, kind=LOGIN_FAIL))
    db.commit()


def next_reset_at() -> datetime:
    return _today_start_utc() + timedelta(days=1)


def use_creation(db: Session, user: User) -> None:
    settings = get_settings()
    limit = settings.daily_character_limit
    if created_today(db, user) >= limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"캐릭터는 하루에 {limit}개까지 만들 수 있어요. 내일 다시 만들어 주세요.",
        )
    service_limit = settings.service_daily_character_limit
    if service_limit and service_used_today(db, (CREATE,)) >= service_limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="오늘은 램플링을 만드는 사람이 많아서 더 만들 수 없어요. 내일 다시 만들어 주세요.",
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


def use_video(db: Session, user: User, character_id: str) -> None:
    """돈이 드는 영상 생성을 시작하기 전에 서비스 전체 이번 달 예산과 이 사용자의 7일 한도를 확인하고 기록한다."""
    if not get_settings().paid_generation:
        return
    check_video_left(db, user)
    db.add(UsageEvent(user_id=user.id, kind=VIDEO, character_id=character_id))
