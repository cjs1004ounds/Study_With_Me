import { loadJSON, saveJSON } from './storage'

export interface StudySession {
  id: string
  characterId: string
  /** ISO 시각 */
  startedAt: string
  endedAt: string
  focusSeconds: number
  /** 시간을 다 채워 끝낸 집중인지 */
  completed: boolean
}

const KEY = 'sessions'
/** 너무 짧은 기록은 남기지 않는다. */
export const MIN_RECORD_SECONDS = 60

export function listSessions(): StudySession[] {
  return loadJSON<StudySession[]>(KEY, [])
}

export function addSession(session: Omit<StudySession, 'id'>): StudySession | null {
  if (session.focusSeconds < MIN_RECORD_SECONDS) return null
  const saved: StudySession = { ...session, id: crypto.randomUUID() }
  const all = listSessions()
  all.push(saved)
  // 기기 저장 공간을 위해 최근 기록만 남긴다.
  saveJSON(KEY, all.slice(-2000))
  return saved
}

/** 로컬 기준 날짜 키 (YYYY-MM-DD) */
export function dayKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function totalsByDay(sessions: StudySession[]): Map<string, number> {
  const totals = new Map<string, number>()
  for (const session of sessions) {
    const key = dayKey(new Date(session.startedAt))
    totals.set(key, (totals.get(key) ?? 0) + session.focusSeconds)
  }
  return totals
}

export function secondsOnDay(sessions: StudySession[], date: Date): number {
  return totalsByDay(sessions).get(dayKey(date)) ?? 0
}

export function lastDays(sessions: StudySession[], days: number, today: Date): { key: string; date: Date; seconds: number }[] {
  const totals = totalsByDay(sessions)
  const result = []
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset)
    const key = dayKey(date)
    result.push({ key, date, seconds: totals.get(key) ?? 0 })
  }
  return result
}

/**
 * 연속 공부 일수.
 * 오늘 아직 공부하지 않았더라도 어제까지 이어졌다면 끊긴 것으로 보지 않는다.
 */
export function streakDays(sessions: StudySession[], today: Date): number {
  const totals = totalsByDay(sessions)
  const has = (offset: number) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset)
    return (totals.get(dayKey(date)) ?? 0) > 0
  }
  let offset = has(0) ? 0 : 1
  let streak = 0
  while (has(offset)) {
    streak += 1
    offset += 1
  }
  return streak
}

export function totalSeconds(sessions: StudySession[]): number {
  return sessions.reduce((sum, session) => sum + session.focusSeconds, 0)
}

/** 월요일부터 오늘까지 이번 주 공부 시간 */
export function thisWeekSeconds(sessions: StudySession[], today: Date): number {
  const offset = (today.getDay() + 6) % 7
  return lastDays(sessions, offset + 1, today).reduce((sum, day) => sum + day.seconds, 0)
}

/** 잔디 모양 달력에 쓸 주 단위 데이터. 맨 오른쪽 열이 이번 주이고, 미래 날짜는 null이다. */
export function heatmapWeeks(
  sessions: StudySession[],
  weeks: number,
  today: Date,
): ({ key: string; date: Date; seconds: number } | null)[][] {
  const totals = totalsByDay(sessions)
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const mondayOffset = (todayStart.getDay() + 6) % 7
  const firstMonday = new Date(todayStart)
  firstMonday.setDate(todayStart.getDate() - mondayOffset - (weeks - 1) * 7)

  const columns = []
  for (let w = 0; w < weeks; w += 1) {
    const column = []
    for (let d = 0; d < 7; d += 1) {
      const date = new Date(firstMonday)
      date.setDate(firstMonday.getDate() + w * 7 + d)
      if (date > todayStart) {
        column.push(null)
        continue
      }
      const key = dayKey(date)
      column.push({ key, date, seconds: totals.get(key) ?? 0 })
    }
    columns.push(column)
  }
  return columns
}

export function totalsByCharacter(sessions: StudySession[]): { characterId: string; seconds: number }[] {
  const totals = new Map<string, number>()
  for (const session of sessions) {
    totals.set(session.characterId, (totals.get(session.characterId) ?? 0) + session.focusSeconds)
  }
  return [...totals.entries()]
    .map(([characterId, seconds]) => ({ characterId, seconds }))
    .sort((a, b) => b.seconds - a.seconds)
}
