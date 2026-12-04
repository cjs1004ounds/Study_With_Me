"""친구끼리 같이 공부하는 방

초대 링크로 신청하고, 방장이 수락해야 들어올 수 있다. 방 안에서는 서로 지금 공부 중인지, 쉬는 중인지 보인다.
실시간 연결 없이 화면이 몇 초마다 다시 물어본다.
"""

import secrets
from datetime import timedelta

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select

from ..deps import DbSession, RequiredUser, StorageDep
from ..models import Presence, RoomMember, StudyRoom, User, UserProfile, utcnow
from ..schemas import (
    PublicUser,
    RoomIn,
    RoomInviteOut,
    RoomMemberOut,
    RoomOut,
    RoomPreviewOut,
    RoomRequestOut,
    RoomSummaryOut,
)
from ..social import as_utc, blocked_between, hand_over_or_close, presence_out, public_user, seat_out, today_seconds

router = APIRouter(prefix="/api/rooms", tags=["rooms"])

# 한 방에 들어올 수 있는 사람(방장 포함). 화면을 네 칸으로 나눠 보여 준다.
ROOM_SIZE = 4
# 한 사람이 들어가 있거나 신청해 둘 수 있는 방
MAX_ROOMS = 5
# 한 방에 쌓일 수 있는 신청
MAX_REQUESTS = 10
# 초대 링크는 하루 동안만 쓸 수 있다.
INVITE_TTL = timedelta(hours=24)


def _new_invite(room: StudyRoom) -> None:
    room.invite_token = secrets.token_urlsafe(16)
    room.invite_expires_at = utcnow() + INVITE_TTL


def _membership(db: DbSession, room_id: str, user_id: str) -> RoomMember | None:
    return db.scalar(select(RoomMember).where(RoomMember.room_id == room_id, RoomMember.user_id == user_id))


def _member_count(room: StudyRoom) -> int:
    return sum(1 for member in room.members if member.status == "member")


def _room_count(db: DbSession, user_id: str) -> int:
    return db.scalar(select(func.count()).select_from(RoomMember).where(RoomMember.user_id == user_id)) or 0


def _my_room(db: DbSession, room_id: str, user: User) -> tuple[StudyRoom, RoomMember]:
    room = db.get(StudyRoom, room_id)
    membership = _membership(db, room_id, user.id) if room else None
    if room is None or membership is None:
        raise HTTPException(status_code=404, detail="공부방을 찾을 수 없어요.")
    return room, membership


def _hosted_room(db: DbSession, room_id: str, user: User) -> StudyRoom:
    room, membership = _my_room(db, room_id, user)
    if room.host_id != user.id or membership.status != "member":
        raise HTTPException(status_code=403, detail="방장만 할 수 있어요.")
    return room


def _room_out(db: DbSession, room: StudyRoom, user: User, storage) -> RoomOut:
    mine = next(member for member in room.members if member.user_id == user.id)
    if mine.status != "member":
        return RoomOut(
            id=room.id, name=room.name, host_id=room.host_id, size=ROOM_SIZE, my_status="pending", members=[]
        )

    joined = [member for member in room.members if member.status == "member"]
    totals = today_seconds(db, [member.user_id for member in joined])
    members: list[RoomMemberOut] = []
    for member in joined:
        other = db.get(User, member.user_id)
        if other is None:
            continue
        presence = db.get(Presence, other.id)
        profile = db.get(UserProfile, other.id)
        share_today = profile.share_today if profile else True
        members.append(
            RoomMemberOut(
                user=public_user(db, other, storage),
                is_host=other.id == room.host_id,
                seat=seat_out(db, other, presence, storage),
                # 방에 같이 들어온 사람끼리는 지금 상태를 보여 준다.
                presence=presence_out(presence),
                today_seconds=totals.get(other.id, 0) if share_today or other.id == user.id else None,
            )
        )
    # 방장이 먼저, 그다음은 들어온 순서
    members.sort(key=lambda item: not item.is_host)

    out = RoomOut(id=room.id, name=room.name, host_id=room.host_id, size=ROOM_SIZE, my_status="member", members=members)
    if room.host_id == user.id:
        for member in room.members:
            if member.status != "pending":
                continue
            other = db.get(User, member.user_id)
            if other is not None:
                out.requests.append(RoomRequestOut(user=public_user(db, other, storage), created_at=member.created_at))
        expires = as_utc(room.invite_expires_at)
        if room.invite_token and expires and expires > utcnow():
            out.invite = RoomInviteOut(token=room.invite_token, expires_at=expires)
    return out


@router.post("", response_model=RoomOut, status_code=status.HTTP_201_CREATED)
def create_room(payload: RoomIn, db: DbSession, user: RequiredUser, storage: StorageDep):
    if _room_count(db, user.id) >= MAX_ROOMS:
        raise HTTPException(status_code=400, detail=f"공부방은 {MAX_ROOMS}개까지 들어가 있을 수 있어요.")
    room = StudyRoom(name=payload.name, host_id=user.id)
    _new_invite(room)
    room.members.append(RoomMember(user_id=user.id, status="member", joined_at=utcnow()))
    db.add(room)
    db.commit()
    return _room_out(db, room, user, storage)


@router.get("", response_model=list[RoomSummaryOut])
def list_rooms(db: DbSession, user: RequiredUser, storage: StorageDep):
    rooms = db.scalars(
        select(StudyRoom)
        .join(RoomMember, RoomMember.room_id == StudyRoom.id)
        .where(RoomMember.user_id == user.id)
        .order_by(RoomMember.created_at)
    ).all()
    result: list[RoomSummaryOut] = []
    for room in rooms:
        mine = next(member for member in room.members if member.user_id == user.id)
        host = db.get(User, room.host_id)
        if host is None:
            continue
        joined = [member for member in room.members if member.status == "member"]
        people: list[PublicUser] = []
        studying = 0
        for member in joined:
            other = db.get(User, member.user_id)
            if other is None:
                continue
            people.append(public_user(db, other, storage))
            if presence_out(db.get(Presence, other.id)).state == "focus":
                studying += 1
        is_host = room.host_id == user.id
        result.append(
            RoomSummaryOut(
                id=room.id,
                name=room.name,
                host=public_user(db, host, storage),
                my_status="member" if mine.status == "member" else "pending",
                is_host=is_host,
                members=people if mine.status == "member" else [],
                studying=studying if mine.status == "member" else 0,
                requests=sum(1 for member in room.members if member.status == "pending") if is_host else 0,
                size=ROOM_SIZE,
            )
        )
    return result


@router.get("/join/{token}", response_model=RoomPreviewOut)
def preview_invite(token: str, db: DbSession, user: RequiredUser, storage: StorageDep):
    room = _room_by_token(db, token)
    host = db.get(User, room.host_id)
    if host is None or blocked_between(db, user.id, host.id):
        raise HTTPException(status_code=404, detail="초대 링크가 만료됐거나 없어요.")
    membership = _membership(db, room.id, user.id)
    return RoomPreviewOut(
        id=room.id,
        name=room.name,
        host=public_user(db, host, storage),
        member_count=_member_count(room),
        size=ROOM_SIZE,
        my_status=membership.status if membership else "none",
    )


def _room_by_token(db: DbSession, token: str) -> StudyRoom:
    room = db.scalar(select(StudyRoom).where(StudyRoom.invite_token == token)) if token else None
    expires = as_utc(room.invite_expires_at) if room else None
    if room is None or expires is None or expires <= utcnow():
        raise HTTPException(status_code=404, detail="초대 링크가 만료됐거나 없어요.")
    return room


@router.post("/join/{token}", response_model=RoomPreviewOut)
def request_join(token: str, db: DbSession, user: RequiredUser, storage: StorageDep):
    room = _room_by_token(db, token)
    if blocked_between(db, user.id, room.host_id):
        raise HTTPException(status_code=404, detail="초대 링크가 만료됐거나 없어요.")
    if _membership(db, room.id, user.id) is None:
        if _member_count(room) >= ROOM_SIZE:
            raise HTTPException(status_code=409, detail=f"이 방은 {ROOM_SIZE}명이 다 찼어요.")
        if sum(1 for member in room.members if member.status == "pending") >= MAX_REQUESTS:
            raise HTTPException(status_code=429, detail="이 방에 들어온 신청이 너무 많아요. 방장에게 알려 주세요.")
        if _room_count(db, user.id) >= MAX_ROOMS:
            raise HTTPException(status_code=400, detail=f"공부방은 {MAX_ROOMS}개까지 들어가 있을 수 있어요.")
        room.members.append(RoomMember(user_id=user.id))
        db.commit()
    return preview_invite(token, db, user, storage)


@router.get("/{room_id}", response_model=RoomOut)
def get_room(room_id: str, db: DbSession, user: RequiredUser, storage: StorageDep):
    room, _ = _my_room(db, room_id, user)
    return _room_out(db, room, user, storage)


@router.post("/{room_id}/invite", response_model=RoomOut)
def renew_invite(room_id: str, db: DbSession, user: RequiredUser, storage: StorageDep):
    """초대 링크를 새로 만든다. 예전 링크로는 더 이상 신청할 수 없다."""
    room = _hosted_room(db, room_id, user)
    _new_invite(room)
    db.commit()
    return _room_out(db, room, user, storage)


@router.delete("/{room_id}/invite", response_model=RoomOut)
def close_invite(room_id: str, db: DbSession, user: RequiredUser, storage: StorageDep):
    room = _hosted_room(db, room_id, user)
    room.invite_token = None
    room.invite_expires_at = None
    db.commit()
    return _room_out(db, room, user, storage)


@router.post("/{room_id}/members/{user_id}/approve", response_model=RoomOut)
def approve_member(room_id: str, user_id: str, db: DbSession, user: RequiredUser, storage: StorageDep):
    room = _hosted_room(db, room_id, user)
    member = _membership(db, room.id, user_id)
    if member is None or member.status != "pending":
        raise HTTPException(status_code=404, detail="신청을 찾을 수 없어요.")
    if _member_count(room) >= ROOM_SIZE:
        raise HTTPException(status_code=409, detail=f"방이 {ROOM_SIZE}명으로 다 찼어요.")
    member.status = "member"
    member.joined_at = utcnow()
    db.commit()
    return _room_out(db, room, user, storage)


@router.delete("/{room_id}/members/{user_id}", response_model=RoomOut)
def remove_member(room_id: str, user_id: str, db: DbSession, user: RequiredUser, storage: StorageDep):
    """방장이 신청을 거절하거나 들어온 사람을 내보낸다."""
    room = _hosted_room(db, room_id, user)
    if user_id == user.id:
        raise HTTPException(status_code=400, detail="방장은 나가기를 눌러 주세요.")
    member = _membership(db, room.id, user_id)
    if member is None:
        raise HTTPException(status_code=404, detail="사람을 찾을 수 없어요.")
    room.members.remove(member)
    db.commit()
    return _room_out(db, room, user, storage)


@router.post("/{room_id}/leave", status_code=status.HTTP_204_NO_CONTENT)
def leave_room(room_id: str, db: DbSession, user: RequiredUser):
    """방에서 나가거나 신청을 취소한다.

    방장이 나가면 가장 먼저 들어온 사람이 방장이 되고, 아무도 없으면 방이 사라진다.
    """
    room, membership = _my_room(db, room_id, user)
    room.members.remove(membership)
    if room.host_id == user.id:
        hand_over_or_close(db, room)
    db.commit()


@router.delete("/{room_id}", status_code=status.HTTP_204_NO_CONTENT)
def close_room(room_id: str, db: DbSession, user: RequiredUser):
    room = _hosted_room(db, room_id, user)
    db.delete(room)
    db.commit()
