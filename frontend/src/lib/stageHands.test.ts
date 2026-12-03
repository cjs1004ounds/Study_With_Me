import { describe, expect, it } from 'vitest'

import { seamRows } from './stageHands'

describe('seamRows', () => {
  it('영상 높이에 맞춰 값을 정한다', () => {
    expect(seamRows(626)).toEqual({ fill: 11, unit: 626 * 0.0016, reveal: 18 })
    expect(seamRows(1252).fill).toBe(23)
  })

  it('손의 깊이(높이 626에서 6~12줄)는 손으로, 소매 끝(3~4줄)은 아닌 쪽으로 잡히게 잰다', () => {
    const { unit } = seamRows(626)
    // 3.5칸에서 넘어가기 시작해서 5.5칸이면 다 넘어간다.
    expect(4 / unit).toBeLessThan(4.5)
    expect(6 / unit).toBeGreaterThan(5.5)
  })

  it('작은 영상에서도 한 칸은 한 줄보다 작아지지 않는다', () => {
    const seam = seamRows(300)
    expect(seam.unit).toBe(1)
    expect(seam.fill).toBeGreaterThanOrEqual(6)
    expect(seam.reveal).toBeGreaterThan(8)
  })
})
