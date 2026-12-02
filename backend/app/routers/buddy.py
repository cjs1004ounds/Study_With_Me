"""공부하는 동안 모델의 도움을 받는 기능: 캐릭터에게 말 걸기, 마칠 때 한마디, 할 일 나누기"""

import logging
from collections import defaultdict
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, HTTPException, status
from pydantic import ValidationError
from sqlalchemy import select

from ..config import get_settings
from ..deps import DbSession, RequiredUser
from ..generators import factory
from ..generators.base import GenerationError
from ..generators.buddy import DaySummary, Moment, TalkTurn, WeekSummary
from ..generators.profile import CharacterProfile
from ..models import Character, StudySession
from ..schemas import (
    RemarkOut,
    RemarkRequest,
    TalkReply,
    TalkRequest,
    TaskSplitOut,
    TaskSplitRequest,
    WeekReviewOut,
    WeekReviewRequest,
)
from ..usage import talks_left, use_assist, use_talk
from .characters import get_owned_character
from .sessions import _as_utc, _streak

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["buddy"])

UNAVAILABLE = "지금은 이 기능을 쓸 수 없어요."
WEEKDAYS = "월화수목금토일"
# 내 캐릭터와 공부한 기록이 없을 때 쓰는 기본 캐릭터
DEFAULT_NAME = "귤이"


def _profile(character: Character) -> CharacterProfile:
    try:
        return CharacterProfile.model_validate(character.profile or {})
    except ValidationError:
        # 예전 형식의 프로필이면 기본값으로 답한다.
        return CharacterProfile()


@router.post("/characters/{character_id}/talk", response_model=TalkReply)
def talk(character_id: str, payload: TalkRequest, db: DbSession, user: RequiredUser):
    """캐릭터에게 건 말에 캐릭터의 말투로 짧게 답한다."""
    character = get_owned_character(db, character_id, user.owner_key)
    buddy = factory.get_buddy()
    if buddy is None:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=UNAVAILABLE)
    if not use_talk(db, user, character.id):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="오늘은 여기까지 이야기할 수 있어요. 내일 또 이야기해요.",
        )

    history = [TalkTurn(mine=turn.mine, text=turn.text.strip()) for turn in payload.history]
    moment = Moment(phase=payload.phase, today_minutes=payload.today_minutes, current_task=payload.current_task.strip())
    try:
        reply = buddy.reply(character.name, _profile(character), payload.message.strip(), history, moment)
    except GenerationError as exc:
        logger.warning("talk failed: %s", exc)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc
    return TalkReply(reply=reply, left=talks_left(db, user))


@router.post("/characters/{character_id}/remark", response_model=RemarkOut)
def remark(character_id: str, payload: RemarkRequest, db: DbSession, user: RequiredUser):
    """하루의 첫 인사나, 오늘 한 일에 맞춘 마무리 인사를 돌려준다.

    모델을 쓸 수 없거나 실패하거나 오늘 횟수를 다 썼으면 line이 null이고, 화면은 미리 써 둔 대사를 쓴다.
    """
    character = get_owned_character(db, character_id, user.owner_key)
    buddy = factory.get_buddy()
    if buddy is None or not use_assist(db, user, character.id):
        return RemarkOut(line=None)

    day = DaySummary(
        today_minutes=payload.today_minutes,
        goal_minutes=payload.goal_minutes,
        streak_days=payload.streak_days,
        done_tasks=[task.strip() for task in payload.done_tasks if task.strip()],
        yesterday_minutes=payload.yesterday_minutes,
        pending_tasks=[task.strip() for task in payload.pending_tasks if task.strip()],
    )
    write = buddy.start_greeting if payload.kind == "start" else buddy.finish_remark
    try:
        return RemarkOut(line=write(character.name, _profile(character), day))
    except GenerationError as exc:
        logger.warning("%s remark failed, using the written lines: %s", payload.kind, exc)
        return RemarkOut(line=None)


@router.post("/tasks/split", response_model=TaskSplitOut)
def split_task(payload: TaskSplitRequest, db: DbSession, user: RequiredUser):
    """할 일 하나를 바로 시작할 수 있는 작은 단계로 나눈다."""
    buddy = factory.get_buddy()
    if buddy is None:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=UNAVAILABLE)
    if not use_assist(db, user):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="오늘은 할 일 나누기를 다 썼어요. 내일 다시 해 주세요.",
        )
    try:
        return TaskSplitOut(steps=buddy.split_task(payload.text.strip()))
    except GenerationError as exc:
        logger.warning("task split failed: %s", exc)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc


@router.post("/stats/review", response_model=WeekReviewOut)
def week_review(payload: WeekReviewRequest, db: DbSession, user: RequiredUser):
    """지난 7일의 공부 기록을 같이 공부한 캐릭터의 말투로 돌아본다.

    모델을 쓸 수 없거나, 최근 2주 동안 공부한 기록이 없거나, 오늘 횟수를 다 썼으면 text가 null이다.
    """
    try:
        zone = ZoneInfo(payload.tz or get_settings().default_timezone)
    except (ZoneInfoNotFoundError, ValueError) as exc:
        raise HTTPException(status_code=400, detail="알 수 없는 시간대예요.") from exc

    sessions = db.scalars(select(StudySession).where(StudySession.owner_id == user.owner_key)).all()
    by_day: dict[date, int] = defaultdict(int)
    for session in sessions:
        by_day[_as_utc(session.started_at).astimezone(zone).date()] += session.focus_seconds

    today = datetime.now(zone).date()
    week = [today - timedelta(days=offset) for offset in range(6, -1, -1)]
    previous = [today - timedelta(days=offset) for offset in range(13, 6, -1)]
    summary = WeekSummary(
        days=[(f"{day.month}월 {day.day}일({WEEKDAYS[day.weekday()]})", by_day.get(day, 0) // 60) for day in week],
        previous_minutes=sum(by_day.get(day, 0) for day in previous) // 60,
        streak_days=_streak({day for day, seconds in by_day.items() if seconds > 0}, today),
    )
    if summary.total_minutes == 0 and summary.previous_minutes == 0:
        return WeekReviewOut(text=None)

    # 지난 7일 동안 가장 오래 같이 공부한 내 캐릭터의 말투로 쓴다.
    by_character: dict[str, int] = defaultdict(int)
    for session in sessions:
        if _as_utc(session.started_at).astimezone(zone).date() >= week[0]:
            by_character[session.character_id] += session.focus_seconds
    character = None
    for character_id, _ in sorted(by_character.items(), key=lambda item: -item[1]):
        candidate = db.get(Character, character_id)
        if candidate is not None and candidate.owner_id == user.owner_key:
            character = candidate
            break
    name = character.name if character else DEFAULT_NAME
    profile = _profile(character) if character else CharacterProfile()

    buddy = factory.get_buddy()
    if buddy is None or not use_assist(db, user, character.id if character else None):
        return WeekReviewOut(text=None)
    try:
        return WeekReviewOut(text=buddy.week_review(name, profile, summary), character_name=name)
    except GenerationError as exc:
        logger.warning("week review failed: %s", exc)
        return WeekReviewOut(text=None)
