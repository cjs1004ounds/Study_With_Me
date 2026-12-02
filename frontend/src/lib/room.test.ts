import { describe, expect, it } from 'vitest'

import { nextUnlock, newlyUnlocked, normalizeRoom, resolveWeather, timeOfDayAt, unlockedDecor } from './room'

const at = (hour: number, minute = 0) => new Date(2026, 11, 2, hour, minute)

describe('timeOfDayAt', () => {
  it('하루를 다섯 구간으로 나눈다', () => {
    expect(timeOfDayAt(at(5, 30))).toBe('dawn')
    expect(timeOfDayAt(at(8))).toBe('morning')
    expect(timeOfDayAt(at(13))).toBe('day')
    expect(timeOfDayAt(at(17))).toBe('sunset')
    expect(timeOfDayAt(at(22))).toBe('night')
    expect(timeOfDayAt(at(2))).toBe('night')
  })
})

describe('resolveWeather', () => {
  it('빗소리를 켜면 창밖에도 비가 온다', () => {
    expect(resolveWeather('sound', true)).toBe('rain')
    expect(resolveWeather('sound', false)).toBe('clear')
    expect(resolveWeather('snow', true)).toBe('snow')
  })
})

describe('소품 열기', () => {
  it('누적 시간에 따라 소품이 열린다', () => {
    expect(unlockedDecor(0)).not.toContain('frame')
    expect(unlockedDecor(3600)).toContain('frame')
    expect(unlockedDecor(10 * 3600)).toContain('cat')
  })

  it('이번 공부로 새로 열린 소품만 돌려준다', () => {
    expect(newlyUnlocked(2.5 * 3600, 3.2 * 3600).map((item) => item.id)).toEqual(['lights'])
    expect(newlyUnlocked(3600, 3600)).toEqual([])
  })

  it('다음에 열릴 소품까지 남은 시간을 알려 준다', () => {
    expect(nextUnlock(1800)).toEqual({ item: expect.objectContaining({ id: 'frame' }), remainingSeconds: 1800 })
    expect(nextUnlock(1000 * 3600)).toBeNull()
  })
})

describe('normalizeRoom', () => {
  it('빠진 항목은 기본값으로 채우고 모르는 소품은 뺀다', () => {
    const room = normalizeRoom({ wallpaper: 'sky', decor: ['plant', 'unknown' as never] })
    expect(room.wallpaper).toBe('sky')
    expect(room.time).toBe('auto')
    expect(room.decor).toEqual(['plant'])
  })
})
