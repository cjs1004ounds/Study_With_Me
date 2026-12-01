/** 쉬는 시간에 하나씩 보여 주는 짧은 휴식 가이드 */
export const REST_TIPS: string[] = [
  '창밖 먼 곳을 20초 동안 바라보세요.',
  '물 한 잔 마시고 오세요.',
  '어깨를 뒤로 천천히 다섯 번 돌려 보세요.',
  '자리에서 일어나 가볍게 걸어 보세요.',
  '눈을 감고 깊게 세 번 숨 쉬어 보세요.',
  '손목과 손가락을 가볍게 풀어 주세요.',
  '휴대폰은 잠시 내려 두고 눈을 쉬게 해 주세요.',
  '방금 공부한 내용을 한 문장으로 떠올려 보세요.',
]

export function restTipAt(index: number): string {
  return REST_TIPS[((index % REST_TIPS.length) + REST_TIPS.length) % REST_TIPS.length]
}
