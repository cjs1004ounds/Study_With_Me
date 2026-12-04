"""친구, 대표 램플링, 지금 상태, 불빛 보내기"""

from fastapi import APIRouter, HTTPException, Response, status
from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.exc import IntegrityError

from ..deps import DbSession, RequiredUser, StorageDep
from ..models import Block, Character, CharacterStatus, Cheer, Friendship, Presence, User, UserProfile, utcnow
from ..schemas import (
    CheerIn,
    CheerOut,
    CheerPreset,
    FriendOut,
    FriendRequestIn,
    FriendRequestOut,
    FriendsOut,
    PresenceIn,
    PublicUser,
    SocialMe,
    SocialMeIn,
)
from ..social import (
    CHEER_MESSAGES,
    are_friends,
    avatar_out,
    blocked_between,
    ensure_profile,
    friend_ids,
    friendship_between,
    normalize_code,
    presence_out,
    public_user,
    today_key,
    today_seconds,
    unused_code,
)

router = APIRouter(prefix="/api", tags=["friends"])

# 한 사람이 가질 수 있는 친구와, 답을 기다리는 보낸 신청 수
MAX_FRIENDS = 100
MAX_OUTGOING = 20


def _social_me(db: DbSession, user: User, storage) -> SocialMe:
    profile = ensure_profile(db, user)
    received = db.scalar(select(func.count()).select_from(Cheer).where(Cheer.receiver_id == user.id)) or 0
    unread = (
        db.scalar(select(func.count()).select_from(Cheer).where(Cheer.receiver_id == user.id, Cheer.read_at.is_(None)))
        or 0
    )
    incoming = (
        db.scalar(
            select(func.count())
            .select_from(Friendship)
            .where(Friendship.addressee_id == user.id, Friendship.status == "pending")
        )
        or 0
    )
    return SocialMe(
        id=user.id,
        display_name=user.display_name,
        avatar=avatar_out(db, user, profile, storage),
        friend_code=profile.friend_code,
        share_today=profile.share_today,
        share_status=profile.share_status,
        cheers_received=received,
        unread_cheers=unread,
        incoming_requests=incoming,
        cheer_presets=[CheerPreset(key=key, text=text) for key, text in CHEER_MESSAGES.items()],
    )


@router.get("/social/me", response_model=SocialMe)
def social_me(db: DbSession, user: RequiredUser, storage: StorageDep):
    return _social_me(db, user, storage)


@router.put("/social/me", response_model=SocialMe)
def update_social_me(payload: SocialMeIn, db: DbSession, user: RequiredUser, storage: StorageDep):
    profile = ensure_profile(db, user)
    if payload.display_name is not None:
        user.display_name = payload.display_name
    if payload.avatar_character_id is not None:
        if payload.avatar_character_id == "":
            profile.avatar_character_id = None
        else:
            character = db.get(Character, payload.avatar_character_id)
            if character is None or character.owner_id != user.owner_key:
                raise HTTPException(status_code=404, detail="램플링을 찾을 수 없어요.")
            if character.status != CharacterStatus.READY:
                raise HTTPException(status_code=400, detail="다 만든 램플링만 대표로 정할 수 있어요.")
            profile.avatar_character_id = character.id
    if payload.share_today is not None:
        profile.share_today = payload.share_today
    if payload.share_status is not None:
        profile.share_status = payload.share_status
    db.commit()
    return _social_me(db, user, storage)


@router.post("/social/me/code", response_model=SocialMe)
def renew_code(db: DbSession, user: RequiredUser, storage: StorageDep):
    """친구 코드를 새로 만든다. 예전 코드와 링크로는 더 이상 신청할 수 없다."""
    profile = ensure_profile(db, user)
    profile.friend_code = unused_code(db)
    db.commit()
    return _social_me(db, user, storage)


def _owner_of_code(db: DbSession, code: str) -> User:
    profile = db.scalar(select(UserProfile).where(UserProfile.friend_code == normalize_code(code)))
    owner = db.get(User, profile.user_id) if profile else None
    if owner is None:
        raise HTTPException(status_code=404, detail="친구 코드를 찾을 수 없어요.")
    return owner


@router.get("/friends/code/{code}", response_model=PublicUser)
def lookup_code(code: str, db: DbSession, user: RequiredUser, storage: StorageDep):
    owner = _owner_of_code(db, code)
    if blocked_between(db, user.id, owner.id):
        raise HTTPException(status_code=404, detail="친구 코드를 찾을 수 없어요.")
    return public_user(db, owner, storage)


@router.get("/friends", response_model=FriendsOut)
def list_friends(db: DbSession, user: RequiredUser, storage: StorageDep):
    rows = db.scalars(
        select(Friendship)
        .where(or_(Friendship.requester_id == user.id, Friendship.addressee_id == user.id))
        .order_by(Friendship.created_at.desc())
    ).all()
    accepted = [row for row in rows if row.status == "accepted"]
    other_ids = [row.addressee_id if row.requester_id == user.id else row.requester_id for row in accepted]
    totals = today_seconds(db, other_ids)
    cheered = set(
        db.scalars(select(Cheer.receiver_id).where(Cheer.sender_id == user.id, Cheer.day == today_key())).all()
    )

    friends: list[FriendOut] = []
    for row, other_id in zip(accepted, other_ids, strict=True):
        other = db.get(User, other_id)
        if other is None:
            continue
        profile = db.get(UserProfile, other_id)
        base = public_user(db, other, storage)
        share_today = profile.share_today if profile else True
        share_status = profile.share_status if profile else True
        presence = presence_out(db.get(Presence, other_id))
        if not share_today:
            presence.goal_minutes = 0
        friends.append(
            FriendOut(
                **base.model_dump(),
                since=row.accepted_at,
                today_seconds=totals.get(other_id, 0) if share_today else None,
                presence=presence if share_status else None,
                cheered_today=other_id in cheered,
            )
        )
    # 공부 중인 친구가 위로 오게 한다.
    order = {"focus": 0, "break": 1, "paused": 2, "idle": 3, "offline": 4}
    friends.sort(key=lambda friend: order[friend.presence.state] if friend.presence else 5)

    def request_out(row: Friendship, other_id: str) -> FriendRequestOut | None:
        other = db.get(User, other_id)
        if other is None:
            return None
        return FriendRequestOut(id=row.id, user=public_user(db, other, storage), created_at=row.created_at)

    incoming = [
        out
        for row in rows
        if row.status == "pending" and row.addressee_id == user.id
        if (out := request_out(row, row.requester_id))
    ]
    outgoing = [
        out
        for row in rows
        if row.status == "pending" and row.requester_id == user.id
        if (out := request_out(row, row.addressee_id))
    ]
    return FriendsOut(friends=friends, incoming=incoming, outgoing=outgoing)


@router.post("/friends/requests", status_code=status.HTTP_201_CREATED)
def send_request(payload: FriendRequestIn, response: Response, db: DbSession, user: RequiredUser):
    target = _owner_of_code(db, payload.code)
    if target.id == user.id:
        raise HTTPException(status_code=400, detail="내 친구 코드예요.")
    if blocked_between(db, user.id, target.id):
        raise HTTPException(status_code=404, detail="친구 코드를 찾을 수 없어요.")

    existing = friendship_between(db, user.id, target.id)
    if existing is not None:
        if existing.status == "accepted":
            raise HTTPException(status_code=409, detail="이미 친구예요.")
        if existing.requester_id == user.id:
            raise HTTPException(status_code=409, detail="이미 친구 신청을 보냈어요.")
        # 상대가 먼저 보낸 신청이 있으면 바로 친구가 된다.
        existing.status = "accepted"
        existing.accepted_at = utcnow()
        db.commit()
        response.status_code = status.HTTP_200_OK
        return {"status": "accepted"}

    if len(friend_ids(db, user.id)) >= MAX_FRIENDS:
        raise HTTPException(status_code=400, detail=f"친구는 {MAX_FRIENDS}명까지 둘 수 있어요.")
    waiting = db.scalar(
        select(func.count())
        .select_from(Friendship)
        .where(Friendship.requester_id == user.id, Friendship.status == "pending")
    )
    if (waiting or 0) >= MAX_OUTGOING:
        raise HTTPException(status_code=429, detail="답을 기다리는 신청이 너무 많아요. 조금 뒤에 다시 보내 주세요.")
    db.add(Friendship(requester_id=user.id, addressee_id=target.id))
    db.commit()
    return {"status": "pending"}


def _my_request(db: DbSession, request_id: str, user: User) -> Friendship:
    row = db.get(Friendship, request_id)
    if row is None or row.status != "pending" or user.id not in (row.requester_id, row.addressee_id):
        raise HTTPException(status_code=404, detail="친구 신청을 찾을 수 없어요.")
    return row


@router.post("/friends/requests/{request_id}/accept", status_code=status.HTTP_204_NO_CONTENT)
def accept_request(request_id: str, db: DbSession, user: RequiredUser):
    row = _my_request(db, request_id, user)
    if row.addressee_id != user.id:
        raise HTTPException(status_code=404, detail="친구 신청을 찾을 수 없어요.")
    if len(friend_ids(db, user.id)) >= MAX_FRIENDS:
        raise HTTPException(status_code=400, detail=f"친구는 {MAX_FRIENDS}명까지 둘 수 있어요.")
    row.status = "accepted"
    row.accepted_at = utcnow()
    db.commit()


@router.delete("/friends/requests/{request_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_request(request_id: str, db: DbSession, user: RequiredUser):
    """받은 신청은 거절하고, 보낸 신청은 취소한다."""
    db.delete(_my_request(db, request_id, user))
    db.commit()


@router.delete("/friends/{friend_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_friend(friend_id: str, db: DbSession, user: RequiredUser):
    row = friendship_between(db, user.id, friend_id)
    if row is None or row.status != "accepted":
        raise HTTPException(status_code=404, detail="친구를 찾을 수 없어요.")
    db.delete(row)
    db.commit()


@router.post("/blocks/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def block_user(user_id: str, db: DbSession, user: RequiredUser):
    """차단하면 친구와 신청이 모두 사라지고, 서로 다시 신청할 수 없다."""
    if user_id == user.id or db.get(User, user_id) is None:
        raise HTTPException(status_code=404, detail="사용자를 찾을 수 없어요.")
    row = friendship_between(db, user.id, user_id)
    if row is not None:
        db.delete(row)
    exists = db.scalar(select(Block.id).where(Block.blocker_id == user.id, Block.blocked_id == user_id))
    if exists is None:
        db.add(Block(blocker_id=user.id, blocked_id=user_id))
    db.commit()


@router.get("/blocks", response_model=list[PublicUser])
def list_blocks(db: DbSession, user: RequiredUser, storage: StorageDep):
    blocked = db.scalars(
        select(User)
        .join(Block, Block.blocked_id == User.id)
        .where(Block.blocker_id == user.id)
        .order_by(Block.created_at.desc())
    ).all()
    return [PublicUser(id=other.id, display_name=other.display_name) for other in blocked]


@router.delete("/blocks/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def unblock_user(user_id: str, db: DbSession, user: RequiredUser):
    db.execute(delete(Block).where(Block.blocker_id == user.id, Block.blocked_id == user_id))
    db.commit()


@router.post("/friends/{friend_id}/cheer", status_code=status.HTTP_201_CREATED)
def send_cheer(friend_id: str, payload: CheerIn, db: DbSession, user: RequiredUser):
    if not are_friends(db, user.id, friend_id):
        raise HTTPException(status_code=404, detail="친구를 찾을 수 없어요.")
    if payload.message is not None and payload.message not in CHEER_MESSAGES:
        raise HTTPException(status_code=400, detail="없는 응원 문구예요.")
    day = today_key()
    sent = db.scalar(
        select(Cheer.id).where(Cheer.sender_id == user.id, Cheer.receiver_id == friend_id, Cheer.day == day)
    )
    if sent is not None:
        raise HTTPException(status_code=409, detail="오늘은 이미 불빛을 보냈어요. 내일 또 보내 주세요.")
    db.add(Cheer(sender_id=user.id, receiver_id=friend_id, message=payload.message, day=day))
    db.commit()
    return {"status": "sent"}


@router.get("/cheers", response_model=list[CheerOut])
def list_cheers(db: DbSession, user: RequiredUser, storage: StorageDep):
    rows = db.scalars(
        select(Cheer).where(Cheer.receiver_id == user.id).order_by(Cheer.created_at.desc()).limit(30)
    ).all()
    result: list[CheerOut] = []
    for row in rows:
        sender = db.get(User, row.sender_id)
        if sender is None:
            continue
        result.append(
            CheerOut(
                id=row.id,
                sender=public_user(db, sender, storage),
                message=row.message,
                text=CHEER_MESSAGES.get(row.message or ""),
                created_at=row.created_at,
                read=row.read_at is not None,
            )
        )
    return result


@router.post("/cheers/read", status_code=status.HTTP_204_NO_CONTENT)
def read_cheers(db: DbSession, user: RequiredUser):
    db.execute(update(Cheer).where(Cheer.receiver_id == user.id, Cheer.read_at.is_(None)).values(read_at=utcnow()))
    db.commit()


@router.put("/presence", status_code=status.HTTP_204_NO_CONTENT)
def report_presence(payload: PresenceIn, db: DbSession, user: RequiredUser):
    """공부 화면이 상태가 바뀔 때와 1분마다 알려 준다."""
    values = {
        "state": payload.state,
        "phase_started_at": payload.phase_started_at if payload.state in ("focus", "break") else None,
        "character_id": payload.character_id,
        "goal_minutes": payload.goal_minutes,
        "updated_at": utcnow(),
    }
    if db.get(Presence, user.id) is None:
        db.add(Presence(user_id=user.id, **values))
        try:
            db.commit()
            return
        except IntegrityError:
            # 화면을 닫을 때와 여는 때의 알림이 겹치면 다른 요청이 먼저 만들었을 수 있다.
            db.rollback()
    db.execute(update(Presence).where(Presence.user_id == user.id).values(**values))
    db.commit()
