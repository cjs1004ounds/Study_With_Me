/**
 * 책상 앞으로 나온 손이 가로로 어디까지 가는지 따라간다.
 *
 * 캐릭터는 책상선보다 조금 아래로 내려 앉히는데, 그러면 몸과 머리카락도 책상 위로 내려온다.
 * 손이 지나가는 구간 안에서는 몸을 책상에 기댄 것처럼 한 줄로 끊고, 구간 밖은 책상 뒤로 넘긴다. (StageVideo)
 *
 * 구간을 장면마다 새로 정하면 그 경계가 흔들려서 지지직거린다. 그래서 구간은 넓어지기만 한다.
 * 손이 글씨를 쓰면서 옆으로 가면 그만큼 넓어지고, 손을 들거나 기지개를 켜도 줄어들지 않는다.
 */
export interface HandSpan {
  /** 구간의 왼쪽 끝과 오른쪽 끝 (영상 픽셀) */
  lo: number
  hi: number
}

/** 손가락 사이나 소매 끝처럼 조금 떨어진 것은 한 덩어리로 본다. */
const JOIN_GAP = 8
/** 이보다 좁은 덩어리는 머리카락 끝이나 지우다 남은 점으로 보고 무시한다. */
const MIN_RUN = 12
/** 손의 양옆에 두는 여유 */
const MARGIN = 6
/** 구간 밖에서 끊는 자리를 방의 책상선까지 올리는 데 쓰는 너비 (영상 픽셀) */
export const SPAN_FEATHER = 28

/**
 * 손이 있는지 볼 두 높이 (책상선에서 아래로 몇 칸인지).
 * 책상선 바로 아래는 지우다 남은 선이 있을 수 있어서 조금 띄우고, 손등 높이 안에서 두 곳을 본다.
 */
export function reachRows(height: number): [number, number] {
  const near = Math.max(2, Math.round(height * 0.006))
  const far = Math.max(near + 2, Math.round(height * 0.014))
  return [near, far]
}

/**
 * 손이 닿아 있는지를 잰 한 줄(0~255)에서, 손과 소매를 아우르는 구간을 찾는다. 없으면 null.
 * step은 한 칸이 차지하는 값의 개수다. (색 네 개가 한 칸이면 4)
 */
export function findHandSpan(row: ArrayLike<number>, width: number, step = 1): HandSpan | null {
  let lo = -1
  let hi = -1
  // 덩어리의 시작과 끝. 가까이 있는 것끼리는 이어 붙인다.
  let start = -1
  let end = -1
  const close = () => {
    if (start >= 0 && end - start + 1 >= MIN_RUN) {
      if (lo < 0) lo = start
      hi = end
    }
    start = -1
  }
  for (let x = 0; x < width; x += 1) {
    if (row[x * step] <= 128) continue
    if (start >= 0 && x - end - 1 > JOIN_GAP) close()
    if (start < 0) start = x
    end = x
  }
  close()
  return lo < 0 ? null : { lo, hi }
}

/** 지금까지의 구간에 새로 찾은 구간을 더한다. 넓어질 때만 새 값을 돌려주고, 그대로면 받은 것을 그대로 돌려준다. */
export function widenSpan(span: HandSpan | null, found: HandSpan | null): HandSpan | null {
  if (!found) return span
  const lo = found.lo - MARGIN
  const hi = found.hi + MARGIN
  if (!span) return { lo, hi }
  if (lo >= span.lo && hi <= span.hi) return span
  return { lo: Math.min(span.lo, lo), hi: Math.max(span.hi, hi) }
}
