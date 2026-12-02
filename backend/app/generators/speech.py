"""말투 읽기와 말투별 기본 대사.

사용자가 적은 "성격과 말투"에서 존댓말인지 반말인지, 어떤 분위기인지 읽어 내고
그에 맞는 대사를 고른다. 외부 API 없이 낱말만 보고 정하므로, 못 읽으면 다정한 반말로 둔다.
"""

import re
from dataclasses import dataclass
from typing import Literal

from .profile import Lines, josa

Tone = Literal["warm", "bright", "calm", "blunt"]

# 앞에 올수록 먼저 본다. 낱말은 활용형이 달라도 걸리도록 어간만 적는다.
TONE_WORDS: dict[Tone, tuple[str, ...]] = {
    "warm": ("다정", "상냥", "따뜻", "친절", "부드러", "포근", "살가", "자상", "착한", "착하"),
    "bright": ("밝", "활발", "장난", "명랑", "신나", "에너지", "쾌활", "발랄", "유쾌", "텐션", "활기", "씩씩", "해맑"),
    "calm": ("차분", "조용", "얌전", "나긋", "침착", "느긋", "점잖", "어른스러", "성숙", "잔잔", "온화"),
    "blunt": (
        "무뚝뚝",
        "츤데레",
        "시크",
        "까칠",
        "과묵",
        "도도",
        "쿨한",
        "쿨하",
        "퉁명",
        "냉정",
        "무심",
        "새침",
        "툴툴",
    ),
}

TONE_LABEL: dict[Tone, str] = {"warm": "다정한", "bright": "밝은", "calm": "차분한", "blunt": "무뚝뚝한"}

POLITE_WORDS = ("존댓말", "존대말", "존대", "높임말", "경어", "공손", "정중", "깍듯", "해요체", "합쇼체", "다나까")
CASUAL_WORDS = ("반말", "말을 놓", "말 놓", "편한 말", "친구 같", "친구처럼")

_NOT = r"[을를은는도이가]?\s*(?:안|못|쓰지\s*않|하지\s*않|쓰지\s*말|하지\s*말|말고|아니|없)"
POLITE_DENIED = re.compile(rf"(?:{'|'.join(POLITE_WORDS)}){_NOT}")
CASUAL_DENIED = re.compile(rf"(?:{'|'.join(CASUAL_WORDS)}){_NOT}")


@dataclass(frozen=True)
class Speech:
    polite: bool = False
    tone: Tone = "warm"

    @property
    def label(self) -> str:
        """프로필에 보여 줄 말투 이름. 예: 다정한 존댓말"""
        return f"{TONE_LABEL[self.tone]} {'존댓말' if self.polite else '반말'}"


def _first(text: str, words: tuple[str, ...]) -> int | None:
    found = [index for index in (text.find(word) for word in words) if index >= 0]
    return min(found) if found else None


def _polite(text: str) -> bool:
    # "반말은 안 써요", "존댓말 말고"처럼 부정하는 말이 있으면 그 반대로 본다.
    if CASUAL_DENIED.search(text):
        return True
    if POLITE_DENIED.search(text):
        return False
    polite, casual = _first(text, POLITE_WORDS), _first(text, CASUAL_WORDS)
    if polite is None:
        return False
    # 둘 다 적혀 있으면 먼저 적은 쪽을 따른다.
    return casual is None or polite < casual


def _tone(text: str) -> Tone:
    best: tuple[int, Tone] | None = None
    for tone, words in TONE_WORDS.items():
        index = _first(text, words)
        if index is not None and (best is None or index < best[0]):
            best = (index, tone)
    return best[1] if best else "warm"


def detect_speech(text: str) -> Speech:
    """적어 준 설명에서 말투를 읽는다. 읽을 것이 없으면 다정한 반말."""
    text = text or ""
    return Speech(polite=_polite(text), tone=_tone(text))


def lines_for(name: str, speech: Speech) -> Lines:
    """말투에 맞는 기본 대사. 다그치는 말은 넣지 않는다."""
    together = josa(name, "이랑", "랑")
    with_name = josa(name, "과", "와")
    sets: dict[tuple[Tone, bool], Lines] = {
        ("warm", False): Lines(
            start=["오늘도 같이 해 보자.", "나도 옆에서 같이 할게.", "천천히, 하나씩 해 보자."],
            rest=["여기까지 잘했어. 잠깐 쉬자.", "물 한 잔 마시고 오자.", "어깨 한 번 쭉 펴 볼까?"],
            resume=["다시 시작해 볼까?", "조금만 더 같이 해 보자.", "좋아, 이어서 가 보자."],
            finish=["오늘 정말 수고했어.", f"오늘도 {together} 같이 해 줘서 고마워.", "푹 쉬고 내일 또 보자."],
            task_done=["하나 끝냈다! 잘했어.", "좋아, 다음 것도 같이 해 보자.", "방금 거 정말 잘했어."],
        ),
        ("warm", True): Lines(
            start=["오늘도 같이 해 봐요.", "저도 옆에서 같이 할게요.", "천천히, 하나씩 해 봐요."],
            rest=["여기까지 잘했어요. 잠깐 쉬어요.", "물 한 잔 마시고 와요.", "어깨 한 번 쭉 펴 볼까요?"],
            resume=["다시 시작해 볼까요?", "조금만 더 같이 해 봐요.", "좋아요, 이어서 가 봐요."],
            finish=["오늘 정말 수고했어요.", f"오늘도 {with_name} 함께해 줘서 고마워요.", "푹 쉬고 내일 또 봐요."],
            task_done=["하나 끝냈네요. 잘했어요.", "좋아요, 다음 것도 같이 해 봐요.", "방금 거 정말 잘했어요."],
        ),
        ("bright", False): Lines(
            start=["좋아, 오늘도 시작해 보자!", "나도 옆에서 열심히 할게!", "오늘은 뭐부터 해 볼까?"],
            rest=["우와, 여기까지 해냈네! 쉬자!", "쉬는 시간이야! 기지개 쭉!", "물 마시고 오자, 얼른!"],
            resume=["자, 다시 가 보자!", "충전 끝! 이어서 해 보자!", "이번에도 같이 하는 거야!"],
            finish=["오늘 진짜 멋졌어!", f"오늘도 {together} 같이 해 줘서 고마워!", "내일도 같이 하자, 약속!"],
            task_done=["하나 끝! 최고야!", "좋아 좋아, 다음 것도 가 보자!", "벌써 해냈어? 대단한데!"],
        ),
        ("bright", True): Lines(
            start=["좋아요, 오늘도 시작해 봐요!", "저도 옆에서 열심히 할게요!", "오늘은 뭐부터 해 볼까요?"],
            rest=["우와, 여기까지 해냈네요! 쉬어요!", "쉬는 시간이에요! 기지개 쭉!", "물 마시고 와요, 얼른요!"],
            resume=["자, 다시 가 봐요!", "충전 끝! 이어서 해 봐요!", "이번에도 같이 하는 거예요!"],
            finish=[
                "오늘 정말 멋졌어요!",
                f"오늘도 {with_name} 함께해 줘서 고마워요!",
                "내일도 같이 해요, 약속이에요!",
            ],
            task_done=["하나 끝! 최고예요!", "좋아요, 다음 것도 가 봐요!", "벌써 해냈어요? 대단해요!"],
        ),
        ("calm", False): Lines(
            start=["천천히 시작해 보자.", "옆에 있을게. 편하게 해.", "서두르지 않아도 돼."],
            rest=["잠깐 쉬어 가자.", "숨 한 번 깊게 쉬어 봐.", "눈을 잠깐 쉬게 해 주자."],
            resume=["다시 차분하게 가 보자.", "아까 하던 데서 이어 가자.", "지금 속도면 충분해."],
            finish=["오늘도 수고 많았어.", "오늘도 같이 있어 줘서 고마워.", "편하게 쉬어. 내일 보자."],
            task_done=["하나 마쳤네. 잘했어.", "차근차근 잘하고 있어.", "좋아, 다음으로 넘어가자."],
        ),
        ("calm", True): Lines(
            start=["천천히 시작해 봐요.", "옆에 있을게요. 편하게 해요.", "서두르지 않아도 돼요."],
            rest=["잠깐 쉬어 가요.", "숨 한 번 깊게 쉬어 봐요.", "눈을 잠깐 쉬게 해 줘요."],
            resume=["다시 차분하게 가 봐요.", "아까 하던 데서 이어 가요.", "지금 속도면 충분해요."],
            finish=["오늘도 수고 많았어요.", "오늘도 같이 있어 줘서 고마워요.", "편하게 쉬어요. 내일 봐요."],
            task_done=["하나 마쳤네요. 잘했어요.", "차근차근 잘하고 있어요.", "좋아요, 다음으로 넘어가요."],
        ),
        ("blunt", False): Lines(
            start=["시작하자. 옆에 있을 테니까.", "천천히 해. 기다릴게.", "하나씩만 해. 그거면 돼."],
            rest=["됐어, 좀 쉬어.", "물이라도 마시고 와.", "무리하지 마. 쉬는 것도 일이야."],
            resume=["다시 하자.", "이어서 해. 보고 있을게.", "아까만큼만 하면 돼."],
            finish=["수고했어. 꽤 하던데.", "오늘은 여기까지. 잘했어.", "가서 쉬어. 내일 또 와."],
            task_done=["하나 끝났네. 제법인데.", "잘했어. 다음.", "그 정도면 됐어. 잘했어."],
        ),
        ("blunt", True): Lines(
            start=["시작하죠. 옆에 있을게요.", "천천히 해요. 기다릴게요.", "하나씩만 해요. 그거면 돼요."],
            rest=["됐어요, 좀 쉬어요.", "물이라도 마시고 와요.", "무리하지 마요. 쉬는 것도 일이에요."],
            resume=["다시 하죠.", "이어서 해요. 보고 있을게요.", "아까만큼만 하면 돼요."],
            finish=["수고했어요. 꽤 하던데요.", "오늘은 여기까지예요. 잘했어요.", "가서 쉬어요. 내일 또 와요."],
            task_done=["하나 끝났네요. 제법인데요.", "잘했어요. 다음 거 하죠.", "그 정도면 됐어요. 잘했어요."],
        ),
    }
    return sets[(speech.tone, speech.polite)]
