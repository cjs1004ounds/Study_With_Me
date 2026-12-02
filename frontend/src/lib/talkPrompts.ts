/** 직접 쓰지 않고 눌러서 보낼 수 있는 짧은 말. 지금 상황에 맞는 것을 보여 준다. */
export type TalkMoment = 'idle' | 'focus' | 'break'

const PROMPTS: Record<TalkMoment, string[]> = {
  idle: ['오늘 뭐부터 할까?', '시작할 힘이 안 나', '오늘 계획 같이 봐 줘'],
  focus: ['집중이 안 돼', '조금만 응원해 줘', '이거 언제 다 하지'],
  break: ['쉬는 동안 뭐 하면 좋을까?', '나 잘하고 있어?', '다음엔 뭐 할까?'],
}

export function talkPrompts(moment: TalkMoment): string[] {
  return PROMPTS[moment]
}
