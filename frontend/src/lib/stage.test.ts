import { describe, expect, it } from 'vitest'

import { DESK_EDGE_Y, SEAT_CENTER_X, SEAT_DROP, SIT_HEIGHT, boxStyle, stageBox, stageScale } from './stage'

const study = { width: 584, height: 510, edge: 486, centerX: 292 }

describe('stageScale', () => {
  it('책상선에서 머리까지가 정해 둔 높이가 되게 한다', () => {
    expect(stageScale(study) * study.edge).toBeCloseTo(SIT_HEIGHT)
  })

  it('값이 이상해도 너무 크거나 작게 그리지 않는다', () => {
    expect(stageScale({ ...study, edge: 0 })).toBe(1)
    expect(stageScale({ ...study, edge: 20 })).toBe(1.6)
    expect(stageScale({ ...study, edge: 5000 })).toBe(0.3)
  })
})

describe('stageBox', () => {
  it('영상의 책상선과 가운데를 방의 책상선과 가운데에 맞춘다', () => {
    const scale = stageScale(study)
    const box = stageBox(study, scale)

    expect(box.top + study.edge * scale).toBeCloseTo(DESK_EDGE_Y)
    expect(box.left + study.centerX * scale).toBeCloseTo(SEAT_CENTER_X)
    expect(box.width).toBeCloseTo(study.width * scale)
  })

  it('크기가 다른 휴식 영상도 같은 자리에 앉는다', () => {
    const scale = stageScale(study)
    // 팔을 들어서 위로 더 길게 잘린 영상
    const rest = { width: 640, height: 600, edge: 576, centerX: 320 }
    const box = stageBox(rest, scale, SEAT_DROP)

    expect(box.top + rest.edge * scale).toBeCloseTo(DESK_EDGE_Y + SEAT_DROP)
    expect(box.left + rest.centerX * scale).toBeCloseTo(SEAT_CENTER_X)
  })
})

describe('boxStyle', () => {
  it('방 크기에 대한 비율로 바꾼다', () => {
    expect(boxStyle({ left: 800, top: 450, width: 400, height: 90 })).toEqual({
      left: '50%',
      top: '50%',
      width: '25%',
      height: '10%',
    })
  })
})
