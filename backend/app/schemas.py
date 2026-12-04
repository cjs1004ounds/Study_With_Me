from datetime import UTC, datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, field_validator

from .generators.profile import Lines


class AssetOut(BaseModel):
    id: str
    type: str
    url: str
    content_type: str
    selected: bool
    meta: dict | None = None


class JobOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    step: str
    status: str
    progress: int
    error: str | None
    created_at: datetime
    started_at: datetime | None
    finished_at: datetime | None


class CharacterSummary(BaseModel):
    id: str
    name: str
    theme: str
    status: str
    icon_url: str | None
    poster_url: str | None
    # 방 장면에 앉힐 배경 없는 캐릭터 이미지와 그 정보
    cutout: AssetOut | None = None
    created_at: datetime


class CharacterOut(CharacterSummary):
    personality: str
    profile: dict | None
    error: str | None
    assets: list[AssetOut]
    jobs: list[JobOut]


class CharacterUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=40)
    personality: str | None = Field(default=None, max_length=500)
    theme: str | None = Field(default=None, max_length=32)


class StudySessionIn(BaseModel):
    character_id: str = Field(max_length=64)
    started_at: datetime
    ended_at: datetime
    focus_seconds: int = Field(ge=1, le=24 * 3600)
    completed: bool = True
    client_ref: str | None = Field(default=None, max_length=64)


class StudySessionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    character_id: str
    started_at: datetime
    ended_at: datetime
    focus_seconds: int
    completed: bool
    client_ref: str | None

    @field_validator("started_at", "ended_at")
    @classmethod
    def ensure_utc(cls, value: datetime) -> datetime:
        # SQLite는 시간대 정보를 저장하지 않고, PostgreSQL은 서버 시간대로 돌려준다.
        # 어느 DB를 쓰든 응답은 항상 UTC로 맞춘다.
        return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


class DailyTotal(BaseModel):
    date: str
    focus_seconds: int


class CharacterTotal(BaseModel):
    character_id: str
    focus_seconds: int


class StatsOut(BaseModel):
    timezone: str
    today_seconds: int
    total_seconds: int
    session_count: int
    streak_days: int
    daily: list[DailyTotal]
    by_character: list[CharacterTotal]


class FigureSelect(BaseModel):
    asset_id: str


class LineSuggestionRequest(BaseModel):
    """말투 이름이나 설명. 예: 다정한 존댓말"""

    speech_style: str = Field(default="", max_length=200)


class LineSuggestion(BaseModel):
    speech_style: str
    lines: Lines


class TalkTurnIn(BaseModel):
    mine: bool
    text: str = Field(min_length=1, max_length=300)


class TalkRequest(BaseModel):
    message: str = Field(min_length=1, max_length=200)
    # 앞서 주고받은 말. 최근 것 몇 개만 보낸다.
    history: list[TalkTurnIn] = Field(default_factory=list, max_length=8)
    phase: Literal["focus", "break", "idle"] = "idle"
    today_minutes: int = Field(default=0, ge=0, le=1440)
    current_task: str = Field(default="", max_length=120)


class TalkReply(BaseModel):
    reply: str
    # 오늘 더 걸 수 있는 말의 수
    left: int


class RemarkRequest(BaseModel):
    # finish: 공부를 마칠 때의 인사, start: 하루의 첫 인사
    kind: Literal["finish", "start"] = "finish"
    today_minutes: int = Field(default=0, ge=0, le=1440)
    goal_minutes: int = Field(default=0, ge=0, le=1440)
    streak_days: int = Field(default=0, ge=0, le=10000)
    done_tasks: list[Annotated[str, Field(max_length=120)]] = Field(default_factory=list, max_length=8)
    # 시작 인사에만 쓴다.
    yesterday_minutes: int = Field(default=0, ge=0, le=1440)
    pending_tasks: list[Annotated[str, Field(max_length=120)]] = Field(default_factory=list, max_length=8)


class RemarkOut(BaseModel):
    # 모델이 쓴 말. 쓸 수 없으면 null이고, 화면은 미리 써 둔 대사를 쓴다.
    line: str | None


class WeekReviewRequest(BaseModel):
    # IANA 시간대 (예: Asia/Seoul). 날짜를 나누는 기준이다.
    tz: str | None = Field(default=None, max_length=64)


class WeekReviewOut(BaseModel):
    # 모델이 쓴 글. 쓸 수 없거나 돌아볼 기록이 없으면 null.
    text: str | None
    # 누구의 말투로 썼는지
    character_name: str | None = None


class TaskSplitRequest(BaseModel):
    text: str = Field(min_length=2, max_length=120)


class TaskSplitOut(BaseModel):
    steps: list[str]


class RegenerateRequest(BaseModel):
    step: Literal["analyze", "figure", "loops"]


# ---------- 로그인 ----------

EMAIL_PATTERN = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


class SignupIn(BaseModel):
    email: str = Field(pattern=EMAIL_PATTERN, max_length=255)
    password: str = Field(min_length=8, max_length=128)
    display_name: str = Field(min_length=1, max_length=40)
    # 메일로 받은 6자리 인증 코드
    code: str | None = Field(default=None, max_length=12)
    # 만 14세 이상이고, 이용약관과 개인정보처리방침에 동의했는지
    agree_terms: bool = False


class SignupCodeIn(BaseModel):
    email: str = Field(pattern=EMAIL_PATTERN, max_length=255)


class LoginIn(BaseModel):
    email: str = Field(max_length=255)
    password: str = Field(max_length=128)


class UserOut(BaseModel):
    id: str
    display_name: str
    email: str | None
    providers: list[str]


class ProviderOut(BaseModel):
    id: str
    label: str


class UsageOut(BaseModel):
    daily_character_limit: int
    created_today: int
    regenerate_limit: int
    resets_at: datetime
    # 올리는 그림의 종류. scene이면 캐릭터가 책상에 앉아 있는 가로 그림 한 장을 받는다.
    source_kind: Literal["character", "scene", "stage"] = "character"
    # 이번 달에 서비스 전체에서 더 만들 수 있는 영상 묶음 수. 제한이 없으면 null.
    videos_left: int | None = None
    # 사용자마다 7일 동안 만들 수 있는 영상 묶음 수와 남은 수. 제한이 없으면 null.
    weekly_video_limit: int | None = None
    my_videos_left: int | None = None
    # 공부하는 동안 모델을 쓸 수 있는지 (말 걸기, 할 일 나누기, 마칠 때 한마디)
    assistant: bool = False


class MeOut(BaseModel):
    user: UserOut | None
    providers: list[ProviderOut]
    usage: UsageOut | None
    # 이메일 가입 방식. code: 메일로 받은 코드로 확인, open: 바로 가입, off: 이메일 가입을 받지 않음
    email_signup: Literal["code", "open", "off"] = "code"


def _utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


# 응답에 쓰는 시각. 어느 DB를 쓰든 UTC로 맞춘다.
UtcDatetime = Annotated[datetime, AfterValidator(_utc)]


class AvatarOut(BaseModel):
    """대표 램플링. 없으면 화면에서 기본 캐릭터(귤이)를 그린다."""

    character_id: str
    name: str
    icon_url: str | None
    cutout: AssetOut | None = None


class PublicUser(BaseModel):
    id: str
    display_name: str
    avatar: AvatarOut | None = None


PresenceState = Literal["focus", "break", "paused", "idle", "offline"]


class PresenceOut(BaseModel):
    state: PresenceState
    phase_started_at: UtcDatetime | None = None
    goal_minutes: int = 0


class PresenceIn(BaseModel):
    state: Literal["focus", "break", "paused", "idle", "offline"]
    phase_started_at: datetime | None = None
    character_id: str | None = Field(default=None, max_length=64)
    goal_minutes: int = Field(default=0, ge=0, le=24 * 60)


class CheerPreset(BaseModel):
    key: str
    text: str


class SocialMe(PublicUser):
    friend_code: str
    share_today: bool
    share_status: bool
    # 지금까지 받은 불빛 수. 인기도처럼 개수만 보인다.
    cheers_received: int
    unread_cheers: int
    incoming_requests: int
    cheer_presets: list[CheerPreset]


class SocialMeIn(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=20)
    # 빈 문자열이면 대표 램플링을 지우고 귤이로 돌아간다.
    avatar_character_id: str | None = Field(default=None, max_length=36)
    share_today: bool | None = None
    share_status: bool | None = None

    @field_validator("display_name")
    @classmethod
    def _strip_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not value:
            raise ValueError("이름을 적어 주세요.")
        return value


class FriendOut(PublicUser):
    since: UtcDatetime | None = None
    # 공개하지 않았으면 None
    today_seconds: int | None = None
    presence: PresenceOut | None = None
    # 오늘 이 친구에게 불빛을 보냈는지
    cheered_today: bool = False


class FriendRequestOut(BaseModel):
    id: str
    user: PublicUser
    created_at: UtcDatetime


class FriendsOut(BaseModel):
    friends: list[FriendOut]
    incoming: list[FriendRequestOut]
    outgoing: list[FriendRequestOut]


class FriendRequestIn(BaseModel):
    code: str = Field(min_length=4, max_length=24)


class CheerIn(BaseModel):
    message: str | None = Field(default=None, max_length=16)


class CheerOut(BaseModel):
    id: str
    sender: PublicUser
    message: str | None
    text: str | None
    created_at: UtcDatetime
    read: bool


class RoomIn(BaseModel):
    name: str = Field(min_length=1, max_length=30)

    @field_validator("name")
    @classmethod
    def _strip_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("방 이름을 적어 주세요.")
        return value


class RoomMemberOut(BaseModel):
    user: PublicUser
    is_host: bool
    # 지금 이 사람의 책상에 앉아 있는 램플링. 없으면 귤이다.
    seat: AvatarOut | None = None
    presence: PresenceOut
    # 공개하지 않았으면 None
    today_seconds: int | None = None


class RoomRequestOut(BaseModel):
    user: PublicUser
    created_at: UtcDatetime


class RoomInviteOut(BaseModel):
    token: str
    expires_at: UtcDatetime


class RoomOut(BaseModel):
    id: str
    name: str
    host_id: str
    size: int
    # member: 들어와 있음, pending: 방장의 수락을 기다림
    my_status: Literal["member", "pending"]
    members: list[RoomMemberOut]
    # 방장에게만 보인다.
    requests: list[RoomRequestOut] = []
    invite: RoomInviteOut | None = None


class RoomSummaryOut(BaseModel):
    id: str
    name: str
    host: PublicUser
    my_status: Literal["member", "pending"]
    is_host: bool
    members: list[PublicUser]
    studying: int
    requests: int
    size: int


class RoomPreviewOut(BaseModel):
    """초대 링크를 연 사람에게 보여 주는 방 정보"""

    id: str
    name: str
    host: PublicUser
    member_count: int
    size: int
    my_status: Literal["none", "member", "pending"]
