"""공부하는 동안 모델의 도움을 받는 기능: 캐릭터에게 말 걸기, 마칠 때 한마디, 할 일 나누기"""

import logging

from fastapi import APIRouter, HTTPException, status
from pydantic import ValidationError

from ..deps import DbSession, RequiredUser
from ..generators import factory
from ..generators.base import GenerationError
from ..generators.buddy import DaySummary, Moment, TalkTurn
from ..generators.profile import CharacterProfile
from ..models import Character
from ..schemas import RemarkOut, RemarkRequest, TalkReply, TalkRequest, TaskSplitOut, TaskSplitRequest
from ..usage import talks_left, use_assist, use_talk
from .characters import get_owned_character

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["buddy"])

UNAVAILABLE = "지금은 이 기능을 쓸 수 없어요."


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
def finish_remark(character_id: str, payload: RemarkRequest, db: DbSession, user: RequiredUser):
    """오늘 한 일에 맞춘 마무리 인사를 돌려준다.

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
    )
    try:
        return RemarkOut(line=buddy.finish_remark(character.name, _profile(character), day))
    except GenerationError as exc:
        logger.warning("finish remark failed, using the written lines: %s", exc)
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
