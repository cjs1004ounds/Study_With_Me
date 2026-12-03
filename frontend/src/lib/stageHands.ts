/**
 * 영상 캐릭터의 책상선 근처를 그릴 때 쓰는 값들. (StageVideo)
 *
 * 몸의 아랫선은 책상선에 반듯하게 맞추고, 책상 앞으로 깊이 나온 손만 그 아래까지 그린다.
 */
export interface SeamRows {
  /** 책상선 위로 이만큼은 영상을 그대로 쓰지 않고 그 윗부분으로 메운다 (영상 픽셀). 경계가 들쭉날쭉한 줄들이다. */
  fill: number
  /** 책상선 아래로 얼마나 내려왔는지 잴 때의 한 칸 (영상 픽셀). 여덟 칸까지 잰다. */
  unit: number
  /** 손이 있는 자리에서 책상선 아래로 보여 주는 높이 (영상 픽셀) */
  reveal: number
}

/**
 * 영상 높이에 맞춰 값을 정한다. 높이 626짜리 영상에서 재서 정한 비율이다.
 *
 * - 몸의 경계는 책상선 위 9줄쯤까지 들쭉날쭉했다. 어두운 소매는 8줄 높이로 네모나게 파여 있었다.
 * - 손은 책상선 아래로 6~12줄, 소매 끝과 단추는 3~4줄 내려와 있었다. 그 사이(3.5~5.5칸)에서 손으로 넘어간다.
 */
export function seamRows(height: number): SeamRows {
  const unit = Math.max(1, height * 0.0016)
  return {
    fill: Math.max(6, Math.round(height * 0.018)),
    unit,
    reveal: Math.round(unit * 18),
  }
}
