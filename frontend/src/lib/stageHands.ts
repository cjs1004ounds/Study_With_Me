/**
 * 책상 앞으로 나온 손이 가로로 어디에 있는지 따라간다.
 *
 * 캐릭터는 책상선보다 조금 아래로 내려 앉히는데, 책상선 아래로 보여도 되는 것은 손과 소매뿐이다.
 * 몸과 머리카락은 책상 뒤에 있어야 하므로, 손이 있는 칸만 책상 앞으로 내보낸다.
 * 손은 글씨를 쓰면서 옆으로 움직이고 기지개를 켤 때는 아예 사라지기 때문에 장면마다 다시 잰다.
 */
export interface HandMask {
  /** 칸마다 손이 책상 앞에 나와 있는지. 255면 나와 있고 0이면 책상 뒤다. */
  level: Uint8Array
  /** 칸마다 손이 보이지 않은 채 지나간 횟수 */
  age: Uint8Array
}

/** 손가락 사이나 소매 끝처럼 조금 떨어진 것은 한 덩어리로 본다. */
const JOIN_GAP = 8
/** 이보다 좁은 덩어리는 머리카락 끝이나 지우다 남은 점으로 보고 무시한다. */
const MIN_RUN = 12
/** 손의 양옆에 두는 여유 */
const MARGIN = 4
/** 손을 잠깐 든 것은 떠난 것으로 치지 않는다. 이 횟수만큼은 그대로 둔다. */
const HOLD = 4
const GONE = HOLD + 1

/**
 * 손이 있는지 볼 두 높이 (책상선에서 아래로 몇 칸인지).
 * 책상선 바로 아래는 지우다 남은 선이 있을 수 있어서 조금 띄우고, 손등 높이 안에서 두 곳을 본다.
 */
export function reachRows(height: number): [number, number] {
  const near = Math.max(2, Math.round(height * 0.006))
  const far = Math.max(near + 2, Math.round(height * 0.014))
  return [near, far]
}

export function createHandMask(width: number): HandMask {
  return { level: new Uint8Array(width), age: new Uint8Array(width).fill(GONE) }
}

/**
 * 손이 닿아 있는지를 잰 한 줄(0~255)로 칸마다의 값을 고친다.
 * step은 한 칸이 차지하는 값의 개수다. (색 네 개가 한 칸이면 4)
 */
export function updateHandMask(mask: HandMask, row: ArrayLike<number>, step = 1): void {
  const width = mask.level.length
  const touched = new Uint8Array(width)
  // 덩어리의 시작과 끝. 가까이 있는 것끼리는 이어 붙인다.
  let start = -1
  let end = -1
  const close = () => {
    if (start >= 0 && end - start + 1 >= MIN_RUN) {
      touched.fill(1, Math.max(0, start - MARGIN), Math.min(width, end + 1 + MARGIN))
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
  for (let x = 0; x < width; x += 1) {
    const age = touched[x] ? 0 : Math.min(GONE, mask.age[x] + 1)
    mask.age[x] = age
    mask.level[x] = age <= HOLD ? 255 : 0
  }
}
