/** 캐릭터와 주고받은 말을 캐릭터별로 브라우저에 모아 둔다. */
import { loadJSON, saveJSON } from './storage'

export interface TalkEntry {
  id: number
  /** 말한 시각 (ISO 문자열) */
  at: string
  from: 'buddy' | 'me'
  text: string
}

/** 캐릭터마다 남겨 두는 말의 수. 넘으면 오래된 것부터 지운다. */
export const TALK_LIMIT = 80
/** 한 번에 걸 수 있는 말의 길이 */
export const MAX_TALK_LENGTH = 200

const key = (characterId: string) => `talk.${characterId}`

export function loadTalk(characterId: string): TalkEntry[] {
  return cleanTalk(loadJSON<unknown>(key(characterId), []))
}

/** 저장돼 있던 값에서 형식이 맞는 것만 남긴다. */
export function cleanTalk(stored: unknown): TalkEntry[] {
  if (!Array.isArray(stored)) return []
  return stored.filter(isEntry).slice(-TALK_LIMIT)
}

export function saveTalk(characterId: string, entries: TalkEntry[]): void {
  saveJSON(key(characterId), entries.slice(-TALK_LIMIT))
}

export function appendTalk(entries: TalkEntry[], from: TalkEntry['from'], text: string, now: Date): TalkEntry[] {
  const last = entries[entries.length - 1]
  // 같은 순간에 두 번 불려도 id가 겹치지 않게 한다.
  const id = Math.max(now.getTime(), (last?.id ?? 0) + 1)
  return [...entries, { id, at: now.toISOString(), from, text }].slice(-TALK_LIMIT)
}

export interface TalkDay {
  /** 예: 12월 3일 */
  label: string
  entries: TalkEntry[]
}

/** 날짜별로 묶는다. 오늘과 어제는 날짜 대신 그렇게 적는다. */
export function groupTalkByDay(entries: TalkEntry[], today: Date): TalkDay[] {
  const days: TalkDay[] = []
  let lastKey = ''
  for (const entry of entries) {
    const date = new Date(entry.at)
    const dayKey = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
    if (dayKey !== lastKey) {
      days.push({ label: dayLabel(date, today), entries: [] })
      lastKey = dayKey
    }
    days[days.length - 1].entries.push(entry)
  }
  return days
}

function dayLabel(date: Date, today: Date): string {
  const start = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime()
  const diff = Math.round((start(today) - start(date)) / 86_400_000)
  if (diff === 0) return '오늘'
  if (diff === 1) return '어제'
  return `${date.getMonth() + 1}월 ${date.getDate()}일`
}

/** 예: 오후 3:07 */
export function talkTime(at: string): string {
  const date = new Date(at)
  const hours = date.getHours()
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${hours < 12 ? '오전' : '오후'} ${hours % 12 === 0 ? 12 : hours % 12}:${minutes}`
}

function isEntry(value: unknown): value is TalkEntry {
  if (typeof value !== 'object' || value === null) return false
  const entry = value as Record<string, unknown>
  return (
    typeof entry.id === 'number' &&
    typeof entry.at === 'string' &&
    (entry.from === 'buddy' || entry.from === 'me') &&
    typeof entry.text === 'string'
  )
}
