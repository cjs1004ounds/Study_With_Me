import { describe, expect, it } from 'vitest'

import { describePresence, liveTodaySeconds, presenceFromTimer, sameReport } from './presence'
import { createTimer } from './timer'

const NOW = Date.parse('2026-12-05T10:30:00Z')

describe('presenceFromTimer', () => {
  it('reports idle and paused without a start time', () => {
    expect(presenceFromTimer(createTimer(), NOW)).toEqual({ state: 'idle', phase_started_at: null })
    expect(presenceFromTimer({ ...createTimer(), status: 'paused', elapsedBeforePause: 60_000 }, NOW)).toEqual({
      state: 'paused',
      phase_started_at: null,
    })
  })

  it('moves the start back by the time spent before a pause', () => {
    const timer = { ...createTimer(), status: 'running' as const, startedAt: NOW - 60_000, elapsedBeforePause: 120_000 }
    expect(presenceFromTimer(timer, NOW)).toEqual({ state: 'focus', phase_started_at: '2026-12-05T10:27:00.000Z' })
    expect(presenceFromTimer({ ...timer, phase: 'shortBreak' }, NOW).state).toBe('break')
  })

  it('compares reports', () => {
    const report = { state: 'focus' as const, phase_started_at: 'a' }
    expect(sameReport(null, report)).toBe(false)
    expect(sameReport(report, { ...report })).toBe(true)
    expect(sameReport(report, { ...report, state: 'break' })).toBe(false)
  })
})

describe('describePresence', () => {
  it('says how long a friend has been focusing', () => {
    const presence = { state: 'focus' as const, phase_started_at: '2026-12-05T10:18:00Z', goal_minutes: 0 }
    expect(describePresence(presence, NOW)).toBe('집중 중 12분째')
    expect(describePresence({ ...presence, phase_started_at: '2026-12-05T10:29:40Z' }, NOW)).toBe('집중 중 방금 시작')
    expect(describePresence({ ...presence, state: 'break' }, NOW)).toBe('쉬는 중')
    expect(describePresence({ ...presence, state: 'offline' }, NOW)).toBe('자리 비움')
  })

  it('adds the running focus time to today', () => {
    const presence = { state: 'focus' as const, phase_started_at: '2026-12-05T10:20:00Z', goal_minutes: 0 }
    expect(liveTodaySeconds(600, presence, NOW)).toBe(1200)
    expect(liveTodaySeconds(600, { ...presence, state: 'break' }, NOW)).toBe(600)
    expect(liveTodaySeconds(600, null, NOW)).toBe(600)
  })
})
