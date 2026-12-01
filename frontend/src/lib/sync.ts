/**
 * 브라우저에 저장한 공부 기록을 서버로 올린다.
 * 서버가 꺼져 있어도 기록은 브라우저에 남아 있다가, 다음에 연결되면 올라간다.
 */
import { api } from './api'
import { listSessions, type StudySession } from './sessions'
import { loadJSON, saveJSON } from './storage'

const SYNCED_KEY = 'sessions.synced'

function syncedIds(): Set<string> {
  return new Set(loadJSON<string[]>(SYNCED_KEY, []))
}

function markSynced(ids: Set<string>): void {
  saveJSON(SYNCED_KEY, [...ids].slice(-4000))
}

async function upload(session: StudySession): Promise<boolean> {
  try {
    await api.postSession({
      character_id: session.characterId,
      started_at: session.startedAt,
      ended_at: session.endedAt,
      focus_seconds: session.focusSeconds,
      completed: session.completed,
      client_ref: session.id,
    })
    return true
  } catch {
    return false
  }
}

let running: Promise<number> | null = null

/** 아직 올리지 않은 기록을 모두 올리고, 올린 개수를 돌려준다. */
export function syncSessions(): Promise<number> {
  if (running) return running
  running = (async () => {
    const synced = syncedIds()
    let uploaded = 0
    for (const session of listSessions()) {
      if (synced.has(session.id)) continue
      if (!(await upload(session))) break
      synced.add(session.id)
      uploaded += 1
    }
    markSynced(synced)
    return uploaded
  })().finally(() => {
    running = null
  })
  return running
}
