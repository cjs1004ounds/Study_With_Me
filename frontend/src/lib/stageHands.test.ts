import { describe, expect, it } from 'vitest'

import { createHandMask, reachRows, updateHandMask } from './stageHands'

function row(width: number, runs: Array<[number, number]>): number[] {
  const out = new Array<number>(width).fill(0)
  for (const [a, b] of runs) for (let x = a; x <= b; x += 1) out[x] = 255
  return out
}

describe('updateHandMask', () => {
  it('처음에는 전부 책상 뒤에 둔다', () => {
    expect(Array.from(createHandMask(10).level)).toEqual(new Array(10).fill(0))
  })

  it('손이 있는 칸과 그 양옆을 책상 앞으로 내보낸다', () => {
    const mask = createHandMask(100)
    updateHandMask(mask, row(100, [[40, 60]]))
    expect(mask.level[35]).toBe(0)
    expect(mask.level[36]).toBe(255)
    expect(mask.level[50]).toBe(255)
    expect(mask.level[64]).toBe(255)
    expect(mask.level[65]).toBe(0)
  })

  it('머리카락 끝이나 지우다 남은 점처럼 좁은 것은 무시한다', () => {
    const mask = createHandMask(100)
    updateHandMask(mask, row(100, [[5, 12], [40, 60], [98, 99]]))
    expect(mask.level[8]).toBe(0)
    expect(mask.level[50]).toBe(255)
    expect(mask.level[98]).toBe(0)
  })

  it('조금 떨어진 소매 끝은 손과 한 덩어리로 본다', () => {
    const mask = createHandMask(100)
    updateHandMask(mask, row(100, [[30, 50], [56, 60], [64, 66]]))
    expect(mask.level[53]).toBe(255)
    expect(mask.level[65]).toBe(255)
    expect(mask.level[75]).toBe(0)
  })

  it('색 값이 네 개씩 묶여 있어도 읽는다', () => {
    const mask = createHandMask(50)
    updateHandMask(mask, row(50, [[10, 25]]).flatMap((v) => [v, v, v, v]), 4)
    expect(mask.level[15]).toBe(255)
    expect(mask.level[35]).toBe(0)
  })

  it('손을 잠깐 든 것은 넘어가고, 떠나 있으면 책상 뒤로 물린다', () => {
    const mask = createHandMask(100)
    updateHandMask(mask, row(100, [[40, 60]]))
    for (let i = 0; i < 4; i += 1) updateHandMask(mask, row(100, []))
    expect(mask.level[50]).toBe(255)
    updateHandMask(mask, row(100, []))
    expect(mask.level[50]).toBe(0)
  })

  it('손이 돌아오면 바로 다시 내보낸다', () => {
    const mask = createHandMask(100)
    updateHandMask(mask, row(100, [[40, 60]]))
    for (let i = 0; i < 20; i += 1) updateHandMask(mask, row(100, []))
    updateHandMask(mask, row(100, [[15, 30]]))
    expect(mask.level[25]).toBe(255)
    expect(mask.level[50]).toBe(0)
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
