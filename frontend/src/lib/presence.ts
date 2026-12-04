/** 공부 화면의 타이머 상태를 친구에게 보이는 상태로 바꾸고, 친구의 상태를 글로 보여 준다. */

import type { Presence, PresenceState } from './api'
import type { TimerState } from './timer'

export interface PresenceReport {
  state: PresenceState
  phase_started_at: string | null
}

/** 타이머 상태로 지금 상태와 이번 구간이 시작된 시각을 만든다. */
export function presenceFromTimer(timer: TimerState, now: number): PresenceReport {
  if (timer.status === 'idle') return { state: 'idle', phase_started_at: null }
  if (timer.status === 'paused') return { state: 'paused', phase_started_at: null }
  // 일시정지했다가 다시 시작했으면 앞서 흐른 시간만큼 시작 시각을 당긴다.
  const started = (timer.startedAt ?? now) - timer.elapsedBeforePause
  return {
    state: timer.phase === 'focus' ? 'focus' : 'break',
    phase_started_at: new Date(started).toISOString(),
  }
}

/** 같은 내용을 여러 번 보내지 않도록 비교할 때 쓴다. */
export function sameReport(a: PresenceReport | null, b: PresenceReport): boolean {
  return a !== null && a.state === b.state && a.phase_started_at === b.phase_started_at
}

export const PRESENCE_LABEL: Record<PresenceState, string> = {
  focus: '집중 중',
  break: '쉬는 중',
  paused: '잠깐 멈춤',
  idle: '공부 준비 중',
  offline: '자리 비움',
}

/** 이번 구간이 시작된 뒤 흐른 분. 시작 시각이 없으면 null */
export function minutesSince(startedAt: string | null, now: number): number | null {
  if (!startedAt) return null
  const started = Date.parse(startedAt)
  if (Number.isNaN(started)) return null
  return Math.max(0, Math.floor((now - started) / 60_000))
}

/** 예) 집중 중 12분째, 쉬는 중, 자리 비움 */
export function describePresence(presence: Presence, now: number): string {
  const label = PRESENCE_LABEL[presence.state]
  const minutes = minutesSince(presence.phase_started_at, now)
  if (presence.state === 'focus' && minutes !== null) return `${label} ${minutes < 1 ? '방금 시작' : `${minutes}분째`}`
  return label
}

/** 오늘 공부한 시간. 지금 집중 중이면 이번 구간에 흐른 시간도 더한다. */
export function liveTodaySeconds(todaySeconds: number, presence: Presence | null, now: number): number {
  if (!presence || presence.state !== 'focus') return todaySeconds
  const minutes = minutesSince(presence.phase_started_at, now)
  return todaySeconds + (minutes ?? 0) * 60
}
