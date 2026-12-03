import { describe, expect, it } from 'vitest'

import { findHandSpan, reachRows, widenSpan } from './stageHands'

function row(width: number, runs: Array<[number, number]>): number[] {
  const out = new Array<number>(width).fill(0)
  for (const [a, b] of runs) for (let x = a; x <= b; x += 1) out[x] = 255
  return out
}

describe('findHandSpan', () => {
  it('두 손을 아우르는 구간을 찾는다', () => {
    expect(findHandSpan(row(200, [[40, 70], [110, 150]]), 200)).toEqual({ lo: 40, hi: 150 })
  })

  it('머리카락 끝이나 지우다 남은 점처럼 좁은 것은 무시한다', () => {
    expect(findHandSpan(row(200, [[5, 12], [40, 70], [190, 192]]), 200)).toEqual({ lo: 40, hi: 70 })
    expect(findHandSpan(row(200, [[5, 12]]), 200)).toBeNull()
  })

  it('조금 떨어진 소매 끝은 손과 한 덩어리로 본다', () => {
    expect(findHandSpan(row(200, [[30, 50], [56, 60], [64, 66]]), 200)).toEqual({ lo: 30, hi: 66 })
  })

  it('색 값이 네 개씩 묶여 있어도 읽는다', () => {
    const rgba = row(100, [[10, 30]]).flatMap((v) => [v, v, v, v])
    expect(findHandSpan(rgba, 100, 4)).toEqual({ lo: 10, hi: 30 })
  })
})

describe('widenSpan', () => {
  it('처음 찾은 구간에 여유를 둔다', () => {
    expect(widenSpan(null, { lo: 100, hi: 300 })).toEqual({ lo: 94, hi: 306 })
  })

  it('손이 옆으로 나가면 넓어지고, 돌아와도 줄어들지 않는다', () => {
    const first = widenSpan(null, { lo: 100, hi: 300 })
    const wider = widenSpan(first, { lo: 60, hi: 300 })
    expect(wider).toEqual({ lo: 54, hi: 306 })
    expect(widenSpan(wider, { lo: 100, hi: 300 })).toBe(wider)
  })

  it('손이 보이지 않아도 구간은 그대로다', () => {
    const span = widenSpan(null, { lo: 100, hi: 300 })
    expect(widenSpan(span, null)).toBe(span)
    expect(widenSpan(null, null)).toBeNull()
  })
})

describe('reachRows', () => {
  it('영상 크기에 맞춰 손을 볼 높이를 정한다', () => {
    expect(reachRows(508)).toEqual([3, 7])
    expect(reachRows(1016)).toEqual([6, 14])
  })

  it('작은 영상에서도 두 높이가 겹치지 않는다', () => {
    const [near, far] = reachRows(120)
    expect(near).toBeGreaterThanOrEqual(2)
    expect(far).toBeGreaterThan(near)
  })
})
