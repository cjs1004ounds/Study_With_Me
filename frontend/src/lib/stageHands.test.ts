import { describe, expect, it } from 'vitest'

import { reachRows } from './stageHands'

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
