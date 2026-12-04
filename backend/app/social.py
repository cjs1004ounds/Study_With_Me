"""친구 기능에서 같이 쓰는 계산. 라우터는 요청을 받고 여기서 값을 만든다."""

import secrets
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import and_, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .config import get_settings
from .models import (
    Block,
    Character,
    CharacterStatus,
    Friendship,
    Presence,
    RoomMember,
    StudyRoom,
    StudySession,
    User,
    UserProfile,
    utcnow,
)
from .schemas import AvatarOut, PresenceOut, PublicUser
from .serializers import character_summary
from .storage import Storage

# 응원 문구. 자유롭게 쓰는 메시지 대신 정해 둔 문구만 보낸다.
CHEER_MESSAGES: dict[str, str] = {
    "together": "같이 힘내자!",
    "good": "오늘도 잘하고 있어",
    "almost": "거의 다 왔어, 조금만 더!",
    "water": "물 한 잔 마시고 와",
    "stretch": "잠깐 기지개 켜자",
    "proud": "오늘 공부한 거 멋져",
}

# 헷갈리는 글자(0, O, 1, I, L)는 뺀다.
_CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
CODE_LENGTH = 8

# 공부 화면은 1분마다 상태를 알려 준다. 이보다 오래 소식이 없으면 자리에 없는 것으로 본다.
PRESENCE_STALE = timedelta(minutes=3)

LIVE_STATES = {"focus", "break", "paused", "idle"}


def new_friend_code() -> str:
    return "".join(secrets.choice(_CODE_LETTERS) for _ in range(CODE_LENGTH))


def normalize_code(code: str) -> str:
    return "".join(letter for letter in code.upper() if letter.isalnum())


def ensure_profile(db: Session, user: User) -> UserProfile:
    profile = db.get(UserProfile, user.id)
    if profile is not None:
        return profile
    profile = UserProfile(user_id=user.id, friend_code=unused_code(db))
    db.add(profile)
    try:
        db.commit()
    except IntegrityError:
        # 화면 여러 곳에서 동시에 처음 열면 다른 요청이 먼저 만들었을 수 있다.
        db.rollback()
        profile = db.get(UserProfile, user.id)
        if profile is None:
            raise
    return profile


def unused_code(db: Session) -> str:
    while True:
        code = new_friend_code()
        if db.scalar(select(UserProfile.user_id).where(UserProfile.friend_code == code)) is None:
            return code


def today_start(now: datetime | None = None) -> datetime:
    """서비스 기준 시간대의 오늘 0시를 UTC로 돌려준다."""
    zone = ZoneInfo(get_settings().default_timezone)
    local = (now or utcnow()).astimezone(zone)
    return local.replace(hour=0, minute=0, second=0, microsecond=0).astimezone(UTC)


def today_key(now: datetime | None = None) -> str:
    zone = ZoneInfo(get_settings().default_timezone)
    return (now or utcnow()).astimezone(zone).date().isoformat()


def today_seconds(db: Session, user_ids: list[str]) -> dict[str, int]:
    if not user_ids:
        return {}
    owners = {f"user:{user_id}": user_id for user_id in user_ids}
    rows = db.execute(
        select(StudySession.owner_id, func.sum(StudySession.focus_seconds))
        .where(StudySession.owner_id.in_(owners), StudySession.started_at >= today_start())
        .group_by(StudySession.owner_id)
    ).all()
    totals = dict.fromkeys(user_ids, 0)
    for owner, seconds in rows:
        totals[owners[owner]] = int(seconds or 0)
    return totals


def as_utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value


def presence_out(presence: Presence | None, now: datetime | None = None) -> PresenceOut:
    now = now or utcnow()
    if presence is None:
        return PresenceOut(state="offline")
    updated = as_utc(presence.updated_at)
    if presence.state not in LIVE_STATES or updated is None or now - updated > PRESENCE_STALE:
        return PresenceOut(state="offline")
    return PresenceOut(
        state=presence.state,
        phase_started_at=as_utc(presence.phase_started_at),
        goal_minutes=presence.goal_minutes,
    )


def avatar_out(db: Session, user: User, profile: UserProfile | None, storage: Storage) -> AvatarOut | None:
    """대표 램플링. 정하지 않았거나 지웠거나 아직 다 만들지 않았으면 None(귤이)이다."""
    if profile is None or profile.avatar_character_id is None:
        return None
    character = db.get(Character, profile.avatar_character_id)
    if character is None or character.owner_id != user.owner_key or character.status != CharacterStatus.READY:
        return None
    summary = character_summary(character, storage)
    return AvatarOut(character_id=character.id, name=character.name, icon_url=summary.icon_url, cutout=summary.cutout)


def public_user(db: Session, user: User, storage: Storage) -> PublicUser:
    profile = db.get(UserProfile, user.id)
    return PublicUser(id=user.id, display_name=user.display_name, avatar=avatar_out(db, user, profile, storage))


def friendship_between(db: Session, one: str, other: str) -> Friendship | None:
    return db.scalar(
        select(Friendship).where(
            or_(
                and_(Friendship.requester_id == one, Friendship.addressee_id == other),
                and_(Friendship.requester_id == other, Friendship.addressee_id == one),
            )
        )
    )


def are_friends(db: Session, one: str, other: str) -> bool:
    friendship = friendship_between(db, one, other)
    return friendship is not None and friendship.status == "accepted"


def blocked_between(db: Session, one: str, other: str) -> bool:
    return (
        db.scalar(
            select(Block.id).where(
                or_(
                    and_(Block.blocker_id == one, Block.blocked_id == other),
                    and_(Block.blocker_id == other, Block.blocked_id == one),
                )
            )
        )
        is not None
    )


def friend_ids(db: Session, user_id: str) -> list[str]:
    rows = db.scalars(
        select(Friendship).where(
            Friendship.status == "accepted",
            or_(Friendship.requester_id == user_id, Friendship.addressee_id == user_id),
        )
    ).all()
    return [row.addressee_id if row.requester_id == user_id else row.requester_id for row in rows]


def seat_out(db: Session, user: User, presence: Presence | None, storage: Storage) -> AvatarOut | None:
    """공부방에서 이 사람의 책상에 앉힐 램플링. 지금 같이 공부하는 램플링이 있으면 그것, 아니면 대표 램플링이다."""
    if presence is not None and presence.character_id and presence_out(presence).state != "offline":
        character = db.get(Character, presence.character_id)
        if character is not None and character.owner_id == user.owner_key and character.status == CharacterStatus.READY:
            summary = character_summary(character, storage)
            return AvatarOut(
                character_id=character.id, name=character.name, icon_url=summary.icon_url, cutout=summary.cutout
            )
        if presence.character_id == "demo":
            return None
    return avatar_out(db, user, db.get(UserProfile, user.id), storage)


def hand_over_or_close(db: Session, room: StudyRoom) -> None:
    """방장이 나간 방은 가장 먼저 들어온 사람에게 넘기고, 아무도 없으면 지운다."""
    joined = sorted(
        (member for member in room.members if member.status == "member"),
        key=lambda member: as_utc(member.joined_at) or as_utc(member.created_at),
    )
    if joined:
        room.host_id = joined[0].user_id
    else:
        db.delete(room)


def leave_all_rooms(db: Session, user_id: str) -> None:
    """탈퇴할 때 들어가 있던 공부방에서 모두 나간다."""
    memberships = db.scalars(select(RoomMember).where(RoomMember.user_id == user_id)).all()
    for membership in memberships:
        room = membership.room
        room.members.remove(membership)
        if room.host_id == user_id:
            hand_over_or_close(db, room)
    db.flush()
