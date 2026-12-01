import { describe, expect, it } from 'vitest'

import { lastDays, secondsOnDay, streakDays, type StudySession } from './sessions'

function session(date: string, minutes: number): StudySession {
  const start = new Date(date)
  return {
    id: date,
    characterId: 'demo',
    startedAt: start.toISOString(),
    endedAt: new Date(start.getTime() + minutes * 60_000).toISOString(),
    focusSeconds: minutes * 60,
    completed: true,
  }
}

const today = new Date(2026, 11, 2, 21, 0)

describe('sessions', () => {
  it('하루 공부 시간을 합친다', () => {
    const sessions = [session('2026-12-02T09:00:00', 25), session('2026-12-02T10:00:00', 50), session('2026-12-01T09:00:00', 25)]
    expect(secondsOnDay(sessions, today)).toBe(75 * 60)
  })

  it('최근 며칠의 기록을 빈 날까지 포함해 돌려준다', () => {
    const sessions = [session('2026-12-02T09:00:00', 25), session('2026-11-30T09:00:00', 50)]
    const week = lastDays(sessions, 3, today)
    expect(week.map((day) => day.seconds)).toEqual([50 * 60, 0, 25 * 60])
  })

  it('연속 공부 일수를 센다', () => {
    const sessions = [
      session('2026-12-02T09:00:00', 25),
      session('2026-12-01T09:00:00', 25),
      session('2026-11-30T09:00:00', 25),
      session('2026-11-28T09:00:00', 25),
    ]
    expect(streakDays(sessions, today)).toBe(3)
  })

  it('오늘 기록이 없어도 어제까지 이어졌으면 유지한다', () => {
    const sessions = [session('2026-12-01T09:00:00', 25), session('2026-11-30T09:00:00', 25)]
    expect(streakDays(sessions, today)).toBe(2)
  })
})
