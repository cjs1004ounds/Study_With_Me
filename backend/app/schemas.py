from datetime import UTC, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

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
    # 이번 달에 더 만들 수 있는 영상 묶음 수. 제한이 없으면 null.
    videos_left: int | None = None
    # 공부하는 동안 모델을 쓸 수 있는지 (말 걸기, 할 일 나누기, 마칠 때 한마디)
    assistant: bool = False


class MeOut(BaseModel):
    user: UserOut | None
    providers: list[ProviderOut]
    usage: UsageOut | None
