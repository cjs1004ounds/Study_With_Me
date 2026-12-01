from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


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


class RegenerateRequest(BaseModel):
    step: Literal["analyze", "figure", "loops"]
