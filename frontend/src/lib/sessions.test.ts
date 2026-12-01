import { describe, expect, it } from 'vitest'

import {
  heatmapWeeks,
  lastDays,
  secondsOnDay,
  streakDays,
  thisWeekSeconds,
  totalsByCharacter,
  type StudySession,
} from './sessions'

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

describe('stats helpers', () => {
  it('이번 주 공부 시간은 월요일부터 센다', () => {
    // 2026-12-02는 수요일
    const sessions = [
      session('2026-11-30T09:00:00', 30),
      session('2026-12-02T09:00:00', 20),
      session('2026-11-29T09:00:00', 60),
    ]
    expect(thisWeekSeconds(sessions, today)).toBe(50 * 60)
  })

  it('잔디 달력은 미래 날짜를 비워 둔다', () => {
    const weeks = heatmapWeeks([session('2026-12-01T09:00:00', 25)], 2, today)
    expect(weeks).toHaveLength(2)
    const thisWeek = weeks[1]
    expect(thisWeek[1]?.seconds).toBe(25 * 60)
    expect(thisWeek[2]?.key).toBe('2026-12-02')
    expect(thisWeek[3]).toBeNull()
  })

  it('캐릭터별 누적 시간을 많은 순서로 정렬한다', () => {
    const sessions = [session('2026-12-01T09:00:00', 10), { ...session('2026-12-01T10:00:00', 30), characterId: 'blue' }]
    expect(totalsByCharacter(sessions)).toEqual([
      { characterId: 'blue', seconds: 1800 },
      { characterId: 'demo', seconds: 600 },
    ])
  })
})
