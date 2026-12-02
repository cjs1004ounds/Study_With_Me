"""캐릭터 프로필 형식과 기본값"""

import re

from pydantic import BaseModel, Field, field_validator

HEX_COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")


class Palette(BaseModel):
    primary: str = "#f5a04a"
    secondary: str = "#e58a35"
    accent: str = "#5f9e5a"

    @field_validator("primary", "secondary", "accent")
    @classmethod
    def check_color(cls, value: str) -> str:
        if not HEX_COLOR.match(value):
            raise ValueError("색은 #RRGGBB 형식이어야 합니다.")
        return value.lower()


class Lines(BaseModel):
    start: list[str] = Field(default_factory=list, max_length=8)
    rest: list[str] = Field(default_factory=list, max_length=8)
    resume: list[str] = Field(default_factory=list, max_length=8)
    finish: list[str] = Field(default_factory=list, max_length=8)
    # 할 일 하나를 끝냈을 때. 예전에 만든 프로필에는 없을 수 있다.
    task_done: list[str] = Field(default_factory=list, max_length=8)


class CharacterProfile(BaseModel):
    summary: str = Field(default="", max_length=300)
    appearance: list[str] = Field(default_factory=list, max_length=10)
    palette: Palette = Field(default_factory=Palette)
    personality_keywords: list[str] = Field(default_factory=list, max_length=6)
    speech_style: str = Field(default="다정한 반말", max_length=40)
    props: list[str] = Field(default_factory=list, max_length=6)
    lines: Lines = Field(default_factory=Lines)
    image_prompt: str = Field(default="", max_length=1000)


def josa(word: str, with_final: str, without_final: str) -> str:
    """이름 뒤에 받침에 맞는 조사를 붙인다. 예: josa("곰돌", "이랑", "랑")은 곰돌이랑"""
    last = word.strip()[-1:] or " "
    code = ord(last)
    if not 0xAC00 <= code <= 0xD7A3:
        return f"{word}{without_final}"
    return f"{word}{with_final if (code - 0xAC00) % 28 else without_final}"
