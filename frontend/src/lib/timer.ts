/**
 * 포모도로 타이머 상태 계산.
 *
 * 1초마다 숫자를 줄이는 방식은 탭이 백그라운드로 가면 느려지기 때문에
 * 시작 시각과 현재 시각의 차이로 남은 시간을 계산한다.
 * 화면과 무관한 순수 함수로 두어 테스트하기 쉽게 만들었다.
 */

export type Phase = 'focus' | 'shortBreak' | 'longBreak'
export type TimerStatus = 'idle' | 'running' | 'paused'

export interface TimerConfig {
  focusMinutes: number
  shortBreakMinutes: number
  longBreakMinutes: number
  /** 집중을 몇 번 마칠 때마다 긴 휴식을 줄지 */
  longBreakEvery: number
  /** 한 구간이 끝나면 다음 구간을 바로 시작할지 */
  autoStartNext: boolean
}

export interface TimerState {
  phase: Phase
  status: TimerStatus
  /** 현재 구간이 (마지막으로) 시작된 시각. 일시정지 중이면 null */
  startedAt: number | null
  /** 일시정지 전까지 흐른 시간(ms) */
  elapsedBeforePause: number
  /** 지금까지 마친 집중 구간 수 */
  completedFocus: number
}

export interface PhaseEndEvent {
  phase: Phase
  /** 이 구간에서 실제로 흐른 시간(ms) */
  elapsedMs: number
  /** 구간이 끝난 시각 */
  endedAt: number
  /** 시간을 다 채워서 끝났는지, 건너뛰었는지 */
  reason: 'completed' | 'skipped'
}

export const PRESETS = {
  classic: { focusMinutes: 25, shortBreakMinutes: 5, longBreakMinutes: 15 },
  deep: { focusMinutes: 50, shortBreakMinutes: 10, longBreakMinutes: 20 },
  light: { focusMinutes: 15, shortBreakMinutes: 3, longBreakMinutes: 10 },
} as const

export const DEFAULT_CONFIG: TimerConfig = {
  ...PRESETS.classic,
  longBreakEvery: 4,
  autoStartNext: true,
}

const MINUTE = 60_000

export function createTimer(): TimerState {
  return { phase: 'focus', status: 'idle', startedAt: null, elapsedBeforePause: 0, completedFocus: 0 }
}

export function phaseDuration(config: TimerConfig, phase: Phase): number {
  switch (phase) {
    case 'focus':
      return config.focusMinutes * MINUTE
    case 'shortBreak':
      return config.shortBreakMinutes * MINUTE
    case 'longBreak':
      return config.longBreakMinutes * MINUTE
  }
}

export function elapsed(state: TimerState, now: number): number {
  if (state.status === 'running' && state.startedAt !== null) {
    return state.elapsedBeforePause + Math.max(0, now - state.startedAt)
  }
  return state.elapsedBeforePause
}

export function remaining(state: TimerState, config: TimerConfig, now: number): number {
  return Math.max(0, phaseDuration(config, state.phase) - elapsed(state, now))
}

export function progress(state: TimerState, config: TimerConfig, now: number): number {
  const total = phaseDuration(config, state.phase)
  return total === 0 ? 1 : Math.min(1, elapsed(state, now) / total)
}

export function start(state: TimerState, now: number): TimerState {
  if (state.status === 'running') return state
  return { ...state, status: 'running', startedAt: now }
}

export function pause(state: TimerState, now: number): TimerState {
  if (state.status !== 'running') return state
  return { ...state, status: 'paused', startedAt: null, elapsedBeforePause: elapsed(state, now) }
}

export function reset(state: TimerState): TimerState {
  return { ...state, status: 'idle', startedAt: null, elapsedBeforePause: 0 }
}

export function nextPhase(state: TimerState, config: TimerConfig): { phase: Phase; completedFocus: number } {
  if (state.phase !== 'focus') {
    return { phase: 'focus', completedFocus: state.completedFocus }
  }
  const completedFocus = state.completedFocus + 1
  const isLong = config.longBreakEvery > 0 && completedFocus % config.longBreakEvery === 0
  return { phase: isLong ? 'longBreak' : 'shortBreak', completedFocus }
}

/**
 * 시간이 다 된 구간을 정리한다.
 * 화면이 꺼져 있던 사이 여러 구간이 지나갔을 수 있으므로 반복해서 넘긴다.
 */
export function tick(
  state: TimerState,
  config: TimerConfig,
  now: number,
): { state: TimerState; events: PhaseEndEvent[] } {
  const events: PhaseEndEvent[] = []
  let current = state

  // 무한 반복을 막기 위한 안전장치
  for (let guard = 0; guard < 100; guard += 1) {
    if (current.status !== 'running' || current.startedAt === null) break

    const duration = phaseDuration(config, current.phase)
    const runFor = elapsed(current, now)
    if (runFor < duration) break

    const endedAt = current.startedAt + (duration - current.elapsedBeforePause)
    events.push({ phase: current.phase, elapsedMs: duration, endedAt, reason: 'completed' })

    const next = nextPhase(current, config)
    current = {
      phase: next.phase,
      completedFocus: next.completedFocus,
      elapsedBeforePause: 0,
      status: config.autoStartNext ? 'running' : 'idle',
      startedAt: config.autoStartNext ? endedAt : null,
    }
  }

  return { state: current, events }
}

/** 현재 구간을 건너뛰고 다음 구간으로 넘어간다. */
export function skip(
  state: TimerState,
  config: TimerConfig,
  now: number,
): { state: TimerState; event: PhaseEndEvent } {
  const event: PhaseEndEvent = {
    phase: state.phase,
    elapsedMs: elapsed(state, now),
    endedAt: now,
    reason: 'skipped',
  }
  const next = nextPhase(state, config)
  const keepRunning = state.status === 'running' && config.autoStartNext
  return {
    event,
    state: {
      phase: next.phase,
      completedFocus: next.completedFocus,
      elapsedBeforePause: 0,
      status: keepRunning ? 'running' : 'idle',
      startedAt: keepRunning ? now : null,
    },
  }
}

export function formatClock(ms: number): string {
  const totalSeconds = Math.ceil(ms / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const mm = String(minutes).padStart(2, '0')
  const ss = String(seconds).padStart(2, '0')
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`
}

export function formatDuration(ms: number): string {
  const totalMinutes = Math.floor(ms / MINUTE)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours === 0) return `${minutes}분`
  if (minutes === 0) return `${hours}시간`
  return `${hours}시간 ${minutes}분`
}

export const PHASE_LABEL: Record<Phase, string> = {
  focus: '집중 시간',
  shortBreak: '쉬는 시간',
  longBreak: '긴 휴식',
}
