import re

import pytest

from app.generators.analyzers import HeuristicAnalyzer, parse_profile_json
from app.generators.speech import TONE_LABEL, Speech, detect_speech, lines_for
from tests.test_generators import make_png

POLITE_ENDING = re.compile(r"(요|죠|니다|까요|네요|데요|예요|에요)[.!?]*$")


@pytest.mark.parametrize(
    ("text", "polite", "tone"),
    [
        ("", False, "warm"),
        ("다정하고 차분함", False, "warm"),
        ("차분하고 다정함", False, "calm"),
        ("장난기 많고 밝음", False, "bright"),
        ("무뚝뚝하지만 챙겨 줌", False, "blunt"),
        ("존댓말을 쓰는 선배", True, "warm"),
        ("조용하고 예의 바른 존댓말", True, "calm"),
        ("츤데레, 반말", False, "blunt"),
        ("항상 높임말로 밝게 응원해 줘", True, "bright"),
        # 부정하는 말은 반대로 읽는다.
        ("반말은 쓰지 않아요", True, "warm"),
        ("존댓말 말고 편하게", False, "warm"),
        ("존댓말은 안 씀", False, "warm"),
        # 둘 다 적으면 먼저 적은 쪽
        ("존댓말을 쓰다가 가끔 반말", True, "warm"),
        ("반말인데 가끔 존댓말", False, "warm"),
    ],
)
def test_detect_speech(text, polite, tone):
    assert detect_speech(text) == Speech(polite=polite, tone=tone)


def test_label_reads_naturally():
    assert Speech(polite=True, tone="warm").label == "다정한 존댓말"
    assert Speech(polite=False, tone="blunt").label == "무뚝뚝한 반말"


def test_label_is_read_back_as_the_same_speech():
    for tone in TONE_LABEL:
        for polite in (True, False):
            speech = Speech(polite=polite, tone=tone)
            assert detect_speech(speech.label) == speech


@pytest.mark.parametrize("tone", list(TONE_LABEL))
@pytest.mark.parametrize("polite", [True, False])
def test_every_line_keeps_the_same_politeness(tone, polite):
    lines = lines_for("곰돌", Speech(polite=polite, tone=tone))

    for moment in ("start", "rest", "resume", "finish", "task_done"):
        sentences = getattr(lines, moment)
        assert len(sentences) == 3
        for sentence in sentences:
            assert len(sentence) <= 24
            # 한 줄에 문장이 둘이면 둘 다 본다.
            for part in filter(None, re.split(r"(?<=[.!?])\s+", sentence)):
                if part.rstrip(".!?").endswith(("쭉", "약속", "끝", "다음")):
                    continue
                assert bool(POLITE_ENDING.search(part)) == polite, part


def test_name_gets_the_right_particle():
    assert "곰돌이랑 같이" in " ".join(lines_for("곰돌", Speech()).finish)
    assert "루나랑 같이" in " ".join(lines_for("루나", Speech()).finish)
    assert "곰돌과 함께" in " ".join(lines_for("곰돌", Speech(polite=True)).finish)
    assert "루나와 함께" in " ".join(lines_for("루나", Speech(polite=True)).finish)


def test_heuristic_analyzer_follows_the_written_speech():
    profile = HeuristicAnalyzer().analyze([make_png((60, 140, 220))], "마히루", "존댓말을 쓰는 다정한 친구")

    assert profile["speech_style"] == "다정한 존댓말"
    assert profile["lines"]["start"][0] == "오늘도 같이 해 봐요."
    assert profile["lines"]["task_done"]


def test_heuristic_analyzer_defaults_to_casual():
    profile = HeuristicAnalyzer().analyze([make_png((60, 140, 220))], "귤이", "")

    assert profile["speech_style"] == "다정한 반말"
    assert profile["lines"]["start"][0] == "오늘도 같이 해 보자."


def test_missing_lines_follow_the_model_speech_style():
    text = '{"summary": "푸른 고양이", "speech_style": "차분한 존댓말", "lines": {"start": ["시작해요."]}}'

    profile = parse_profile_json(text, "루나")

    assert profile["lines"]["start"] == ["시작해요."]
    assert profile["lines"]["rest"][0] == "잠깐 쉬어 가요."
    assert profile["lines"]["task_done"][0] == "하나 마쳤네요. 잘했어요."
