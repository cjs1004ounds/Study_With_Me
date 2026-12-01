import { describe, expect, it } from 'vitest'

import {
  DEFAULT_CONFIG,
  createTimer,
  formatClock,
  formatDuration,
  pause,
  remaining,
  reset,
  skip,
  start,
  tick,
  type TimerConfig,
} from './timer'

const MIN = 60_000
const config: TimerConfig = { ...DEFAULT_CONFIG, focusMinutes: 25, shortBreakMinutes: 5, longBreakMinutes: 15 }

describe('timer', () => {
  it('시작 시각을 기준으로 남은 시간을 계산한다', () => {
    const running = start(createTimer(), 0)
    expect(remaining(running, config, 10 * MIN)).toBe(15 * MIN)
  })

  it('일시정지한 동안에는 시간이 흐르지 않는다', () => {
    let state = start(createTimer(), 0)
    state = pause(state, 10 * MIN)
    expect(remaining(state, config, 30 * MIN)).toBe(15 * MIN)

    state = start(state, 30 * MIN)
    expect(remaining(state, config, 35 * MIN)).toBe(10 * MIN)
  })

  it('집중이 끝나면 쉬는 시간으로 넘어가고 이벤트를 남긴다', () => {
    const state = start(createTimer(), 0)
    const result = tick(state, config, 25 * MIN + 1000)

    expect(result.events).toHaveLength(1)
    expect(result.events[0]).toMatchObject({ phase: 'focus', elapsedMs: 25 * MIN, endedAt: 25 * MIN })
    expect(result.state.phase).toBe('shortBreak')
    expect(result.state.completedFocus).toBe(1)
    expect(remaining(result.state, config, 25 * MIN + 1000)).toBe(5 * MIN - 1000)
  })

  it('네 번째 집중이 끝나면 긴 휴식을 준다', () => {
    let state = { ...start(createTimer(), 0), completedFocus: 3 }
    state = tick(state, config, 25 * MIN).state
    expect(state.phase).toBe('longBreak')
  })

  it('화면이 꺼진 동안 여러 구간이 지나가도 순서대로 정리한다', () => {
    const state = start(createTimer(), 0)
    // 집중 25분 + 휴식 5분 + 집중 10분
    const result = tick(state, config, 40 * MIN)

    expect(result.events.map((event) => event.phase)).toEqual(['focus', 'shortBreak'])
    expect(result.state.phase).toBe('focus')
    expect(remaining(result.state, config, 40 * MIN)).toBe(15 * MIN)
  })

  it('자동 시작을 끄면 구간이 끝난 뒤 멈춘다', () => {
    const manual = { ...config, autoStartNext: false }
    const result = tick(start(createTimer(), 0), manual, 26 * MIN)

    expect(result.state.phase).toBe('shortBreak')
    expect(result.state.status).toBe('idle')
    expect(remaining(result.state, manual, 60 * MIN)).toBe(5 * MIN)
  })

  it('건너뛰면 흐른 시간만 기록하고 다음 구간으로 넘어간다', () => {
    const result = skip(start(createTimer(), 0), config, 7 * MIN)

    expect(result.event).toMatchObject({ phase: 'focus', elapsedMs: 7 * MIN, reason: 'skipped' })
    expect(result.state.phase).toBe('shortBreak')
    expect(result.state.status).toBe('running')
  })

  it('초기화하면 같은 구간을 처음부터 다시 시작할 수 있다', () => {
    const state = reset(start(createTimer(), 0))
    expect(state.status).toBe('idle')
    expect(remaining(state, config, 99 * MIN)).toBe(25 * MIN)
  })
})

describe('format', () => {
  it('시계 형식으로 보여 준다', () => {
    expect(formatClock(25 * MIN)).toBe('25:00')
    expect(formatClock(59_001)).toBe('01:00')
    expect(formatClock(61 * MIN)).toBe('1:01:00')
  })

  it('공부 시간을 읽기 쉽게 보여 준다', () => {
    expect(formatDuration(45 * MIN)).toBe('45분')
    expect(formatDuration(120 * MIN)).toBe('2시간')
    expect(formatDuration(135 * MIN)).toBe('2시간 15분')
  })
})
