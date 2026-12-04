import uuid
from datetime import UTC, datetime
from enum import StrEnum

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def new_id() -> str:
    return str(uuid.uuid4())


def utcnow() -> datetime:
    return datetime.now(UTC)


class CharacterStatus(StrEnum):
    DRAFT = "draft"
    ANALYZING = "analyzing"
    REVIEW_PROFILE = "review_profile"
    GENERATING_FIGURE = "generating_figure"
    PICK_FIGURE = "pick_figure"
    GENERATING_LOOPS = "generating_loops"
    REVIEW_LOOPS = "review_loops"
    READY = "ready"
    FAILED = "failed"


class AssetType(StrEnum):
    SOURCE = "source"
    FIGURE = "figure"
    ICON = "icon"
    STUDY_LOOP = "study_loop"
    BREAK_LOOP = "break_loop"
    POSTER = "poster"
    CUTOUT = "cutout"
    # 배경을 빼기 전의 원본 영상. 배경 빼기를 고쳤을 때 돈을 들이지 않고 다시 뺄 수 있게 남겨 둔다.
    # 화면에는 보내지 않는다.
    RAW_LOOP = "raw_loop"


class Character(Base):
    __tablename__ = "characters"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    owner_id: Mapped[str] = mapped_column(String(64), index=True)
    name: Mapped[str] = mapped_column(String(40))
    personality: Mapped[str] = mapped_column(Text, default="")
    theme: Mapped[str] = mapped_column(String(32), default="my-room")
    status: Mapped[str] = mapped_column(String(32), default=CharacterStatus.DRAFT)
    rights_confirmed: Mapped[bool] = mapped_column(Boolean, default=False)
    profile: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    assets: Mapped[list["Asset"]] = relationship(
        back_populates="character", cascade="all, delete-orphan", order_by="Asset.created_at"
    )
    jobs: Mapped[list["GenerationJob"]] = relationship(
        back_populates="character", cascade="all, delete-orphan", order_by="GenerationJob.created_at"
    )


class Asset(Base):
    __tablename__ = "assets"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    character_id: Mapped[str] = mapped_column(ForeignKey("characters.id", ondelete="CASCADE"), index=True)
    type: Mapped[str] = mapped_column(String(32))
    storage_key: Mapped[str] = mapped_column(String(255))
    content_type: Mapped[str] = mapped_column(String(64))
    # 같은 종류의 후보가 여러 개일 때 최종으로 고른 것
    selected: Mapped[bool] = mapped_column(Boolean, default=False)
    meta: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    character: Mapped[Character] = relationship(back_populates="assets")


class GenerationJob(Base):
    __tablename__ = "generation_jobs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    character_id: Mapped[str] = mapped_column(ForeignKey("characters.id", ondelete="CASCADE"), index=True)
    step: Mapped[str] = mapped_column(String(32))
    status: Mapped[str] = mapped_column(String(16), default="queued")
    progress: Mapped[int] = mapped_column(Integer, default=0)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    character: Mapped[Character] = relationship(back_populates="jobs")


class StudySession(Base):
    __tablename__ = "study_sessions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    owner_id: Mapped[str] = mapped_column(String(64), index=True)
    # 기본 캐릭터처럼 서버에 없는 캐릭터도 기록할 수 있게 외래 키로 묶지 않는다.
    character_id: Mapped[str] = mapped_column(String(64))
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    ended_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    focus_seconds: Mapped[int] = mapped_column(Integer)
    completed: Mapped[bool] = mapped_column(Boolean, default=True)
    # 클라이언트에서 만든 기록 id. 같은 기록을 두 번 올려도 한 번만 저장한다.
    client_ref: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class User(Base):
    """로그인한 사용자. 이메일 가입이나 카카오, 네이버 로그인으로 만들어진다."""

    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    email: Mapped[str | None] = mapped_column(String(255), unique=True, nullable=True)
    password_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    display_name: Mapped[str] = mapped_column(String(40))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # 이용약관과 개인정보처리방침에 동의한 때. 이 기능을 넣기 전에 가입한 계정은 비어 있다.
    terms_agreed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    accounts: Mapped[list["OAuthAccount"]] = relationship(back_populates="user", cascade="all, delete-orphan")

    @property
    def owner_key(self) -> str:
        """캐릭터와 공부 기록의 owner_id로 쓰는 값"""
        return f"user:{self.id}"


class OAuthAccount(Base):
    """카카오, 네이버 계정과 사용자 연결"""

    __tablename__ = "oauth_accounts"
    __table_args__ = (UniqueConstraint("provider", "provider_user_id", name="uq_oauth_provider_user"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    provider: Mapped[str] = mapped_column(String(16))
    provider_user_id: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    user: Mapped[User] = relationship(back_populates="accounts")


class AuthSession(Base):
    """로그인 상태. 쿠키에는 원래 토큰을, DB에는 해시만 저장한다."""

    __tablename__ = "auth_sessions"

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class UsageEvent(Base):
    """비용이 드는 생성 작업 기록. 캐릭터를 지워도 남아서 하루 횟수 제한에 쓴다."""

    __tablename__ = "usage_events"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(16))
    character_id: Mapped[str | None] = mapped_column(String(36), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)


class UserProfile(Base):
    """친구에게 보이는 내 정보와 공개 범위. 처음 친구 기능을 열 때 만든다."""

    __tablename__ = "user_profiles"

    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    # 친구 추가에 쓰는 코드. 다시 만들면 예전 코드와 링크는 더 이상 쓸 수 없다.
    friend_code: Mapped[str] = mapped_column(String(16), unique=True)
    # 대표 램플링. 없거나 지워졌으면 기본 캐릭터(귤이)로 보인다.
    avatar_character_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    # 친구에게 오늘 공부 시간과 목표를 보여 줄지
    share_today: Mapped[bool] = mapped_column(Boolean, default=True)
    # 친구에게 지금 공부 중인지, 쉬는 중인지 보여 줄지
    share_status: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Presence(Base):
    """공부 화면이 알려 주는 지금 상태. 한동안 소식이 없으면 자리에 없는 것으로 본다."""

    __tablename__ = "presences"

    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    # focus: 집중 중, break: 쉬는 중, paused: 잠깐 멈춤, idle: 공부 화면만 켜 둠, offline: 공부 화면을 닫음
    state: Mapped[str] = mapped_column(String(16), default="idle")
    # 지금 구간이 시작된 시각. 흐른 시간은 화면에서 계산한다.
    phase_started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    character_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    goal_minutes: Mapped[int] = mapped_column(Integer, default=0)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Friendship(Base):
    """친구 신청과 친구 관계. 받은 사람이 수락하면 accepted가 된다."""

    __tablename__ = "friendships"
    __table_args__ = (UniqueConstraint("requester_id", "addressee_id", name="uq_friendship_pair"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    requester_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    addressee_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    status: Mapped[str] = mapped_column(String(16), default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Block(Base):
    """차단. 차단한 사람에게는 친구 신청과 불빛을 보낼 수 없다."""

    __tablename__ = "blocks"
    __table_args__ = (UniqueConstraint("blocker_id", "blocked_id", name="uq_block_pair"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    blocker_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    blocked_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Cheer(Base):
    """친구에게 보낸 불빛. 같은 친구에게는 하루에 한 번만 보낼 수 있다."""

    __tablename__ = "cheers"
    __table_args__ = (UniqueConstraint("sender_id", "receiver_id", "day", name="uq_cheer_per_day"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    sender_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    receiver_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    # 정해 둔 응원 문구의 이름. 문구 없이 불빛만 보낼 수도 있다.
    message: Mapped[str | None] = mapped_column(String(16), nullable=True)
    # 보낸 날(서비스 기준 시간대). 하루 한 번 제한에 쓴다.
    day: Mapped[str] = mapped_column(String(10))
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)


class StudyRoom(Base):
    """친구끼리 같이 공부하는 방. 초대 링크로 신청하고 방장이 수락해야 들어올 수 있다."""

    __tablename__ = "study_rooms"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    name: Mapped[str] = mapped_column(String(30))
    host_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    # 초대 링크에 넣는 값. 새로 만들면 예전 링크는 쓸 수 없고, 비우면 링크로 신청할 수 없다.
    invite_token: Mapped[str | None] = mapped_column(String(32), unique=True, nullable=True)
    invite_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    members: Mapped[list["RoomMember"]] = relationship(
        back_populates="room", cascade="all, delete-orphan", order_by="RoomMember.created_at"
    )


class RoomMember(Base):
    """공부방에 들어온 사람과 들어오려고 신청한 사람. 방장이 수락하면 member가 된다."""

    __tablename__ = "room_members"
    __table_args__ = (UniqueConstraint("room_id", "user_id", name="uq_room_member"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    room_id: Mapped[str] = mapped_column(ForeignKey("study_rooms.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    # pending: 방장의 수락을 기다림, member: 들어옴
    status: Mapped[str] = mapped_column(String(16), default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    joined_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    room: Mapped[StudyRoom] = relationship(back_populates="members")


class EmailCode(Base):
    """이메일로 가입할 때 보내는 인증 코드. 코드 자체는 저장하지 않고 해시만 둔다."""

    __tablename__ = "email_codes"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    email: Mapped[str] = mapped_column(String(255), index=True)
    code_hash: Mapped[str] = mapped_column(String(64))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # 틀린 횟수. 너무 많이 틀리면 그 코드는 더 쓸 수 없다.
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
