import { describe, expect, it } from 'vitest'

import { reachRows } from './stageHands'

describe('reachRows', () => {
  it('책상선 바로 아래의 두 높이를 본다', () => {
    expect(reachRows(508)).toEqual([1, 2])
    expect(reachRows(626)).toEqual([1, 2])
    expect(reachRows(1016)).toEqual([2, 4])
  })

  it('손이 책상선 아래로 조금만 내려와도 잡히게 얕게 본다', () => {
    // 지금 캐릭터의 손은 높이 626짜리 영상에서 책상선 아래로 6칸쯤 내려온다. 그보다 얕게 봐야 한다.
    for (const height of [508, 626, 768, 1016]) {
      const [near, far] = reachRows(height)
      expect(near).toBeGreaterThanOrEqual(1)
      expect(far).toBeGreaterThan(near)
      expect(far / height).toBeLessThanOrEqual(4 / 626)
    }
  })

  it('작은 영상에서도 두 높이가 겹치지 않는다', () => {
    expect(reachRows(120)).toEqual([1, 2])
  })
})
