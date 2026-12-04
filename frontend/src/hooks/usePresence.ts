import { useEffect, useRef } from 'react'

import { api } from '../lib/api'
import { presenceFromTimer, sameReport, type PresenceReport } from '../lib/presence'
import type { TimerState } from '../lib/timer'

// 서버는 3분 넘게 소식이 없으면 자리에 없는 것으로 본다. 그보다 자주 알려 준다.
const HEARTBEAT_MS = 60_000

interface Options {
  enabled: boolean
  timer: TimerState
  characterId: string
  goalMinutes: number
}

/**
 * 친구와 공부방에 지금 공부 중인지, 쉬는 중인지 알려 준다.
 * 상태가 바뀔 때 바로 보내고, 그 사이에는 1분마다 살아 있다고 알린다. 화면을 닫으면 자리 비움으로 바꾼다.
 */
export function usePresence({ enabled, timer, characterId, goalMinutes }: Options) {
  const last = useRef<PresenceReport | null>(null)
  const latest = useRef({ timer, characterId, goalMinutes })

  useEffect(() => {
    latest.current = { timer, characterId, goalMinutes }
  }, [timer, characterId, goalMinutes])

  // 상태가 바뀌었을 때
  useEffect(() => {
    if (!enabled) return
    const report = presenceFromTimer(timer, Date.now())
    if (sameReport(last.current, report)) return
    last.current = report
    api.reportPresence({ ...report, character_id: characterId, goal_minutes: goalMinutes }).catch(() => undefined)
  }, [enabled, timer, characterId, goalMinutes])

  // 1분마다, 그리고 화면을 닫을 때
  useEffect(() => {
    if (!enabled) return
    const send = (keepalive = false, offline = false) => {
      const { timer: current, characterId: id, goalMinutes: goal } = latest.current
      const report = offline
        ? { state: 'offline' as const, phase_started_at: null }
        : presenceFromTimer(current, Date.now())
      last.current = offline ? null : report
      return api.reportPresence({ ...report, character_id: id, goal_minutes: goal }, keepalive).catch(() => undefined)
    }
    const beat = window.setInterval(() => {
      if (document.visibilityState === 'visible' || latest.current.timer.status === 'running') void send()
    }, HEARTBEAT_MS)
    const leave = () => void send(true, true)
    window.addEventListener('pagehide', leave)
    return () => {
      window.clearInterval(beat)
      window.removeEventListener('pagehide', leave)
      leave()
    }
  }, [enabled])
}
