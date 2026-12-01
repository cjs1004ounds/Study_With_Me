import { useCallback, useEffect, useRef, useState } from 'react'

import { loadJSON, saveJSON } from '../lib/storage'
import {
  createTimer,
  pause as pauseTimer,
  progress as progressOf,
  remaining as remainingOf,
  reset as resetTimer,
  skip as skipTimer,
  start as startTimer,
  tick,
  type PhaseEndEvent,
  type TimerConfig,
  type TimerState,
} from '../lib/timer'

const STATE_KEY = 'timer.state'
const TICK_MS = 250

interface Options {
  config: TimerConfig
  onPhaseEnd: (event: PhaseEndEvent) => void
}

/**
 * 타이머 상태를 들고 있으면서 주기적으로 시간을 확인한다.
 * 새로고침해도 진행 중인 타이머가 이어지도록 상태를 브라우저에 저장한다.
 */
export function useStudyTimer({ config, onPhaseEnd }: Options) {
  const [state, setState] = useState<TimerState>(() => loadJSON(STATE_KEY, createTimer()))
  const [now, setNow] = useState(() => Date.now())

  const stateRef = useRef(state)
  const configRef = useRef(config)
  const onPhaseEndRef = useRef(onPhaseEnd)

  useEffect(() => {
    configRef.current = config
  }, [config])

  useEffect(() => {
    onPhaseEndRef.current = onPhaseEnd
  }, [onPhaseEnd])

  const commit = useCallback((next: TimerState) => {
    stateRef.current = next
    setState(next)
    saveJSON(STATE_KEY, next)
  }, [])

  const check = useCallback(() => {
    const current = Date.now()
    setNow(current)
    const result = tick(stateRef.current, configRef.current, current)
    if (result.events.length > 0) {
      commit(result.state)
      result.events.forEach((event) => onPhaseEndRef.current(event))
    }
  }, [commit])

  useEffect(() => {
    // 새로고침 전 상태가 남아 있을 수 있으니 바로 한 번 확인한다.
    const first = window.setTimeout(check, 0)
    const timer = window.setInterval(check, TICK_MS)
    const onVisible = () => check()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [check])

  const start = useCallback(() => commit(startTimer(stateRef.current, Date.now())), [commit])
  const pause = useCallback(() => commit(pauseTimer(stateRef.current, Date.now())), [commit])
  const reset = useCallback(() => commit(resetTimer(stateRef.current)), [commit])

  const skip = useCallback(() => {
    const result = skipTimer(stateRef.current, configRef.current, Date.now())
    commit(result.state)
    onPhaseEndRef.current(result.event)
  }, [commit])

  /** 진행 중인 집중을 끝내고 처음 상태로 돌린다. 흐른 시간은 이벤트로 넘겨 기록할 수 있게 한다. */
  const finish = useCallback((): PhaseEndEvent | null => {
    const current = stateRef.current
    const at = Date.now()
    const elapsedMs = current.status === 'idle' ? 0 : phaseElapsed(current, at)
    const event: PhaseEndEvent | null =
      current.phase === 'focus' && elapsedMs > 0 ? { phase: 'focus', elapsedMs, endedAt: at, reason: 'skipped' } : null
    commit(createTimer())
    return event
  }, [commit])

  return {
    state,
    now,
    remainingMs: remainingOf(state, config, now),
    progress: progressOf(state, config, now),
    start,
    pause,
    reset,
    skip,
    finish,
  }
}

function phaseElapsed(state: TimerState, now: number): number {
  if (state.status === 'running' && state.startedAt !== null) {
    return state.elapsedBeforePause + (now - state.startedAt)
  }
  return state.elapsedBeforePause
}
