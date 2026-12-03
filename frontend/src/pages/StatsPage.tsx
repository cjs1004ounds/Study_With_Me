import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import WeekReview from '../components/stats/WeekReview'
import { useApiStatus } from '../hooks/useApiStatus'
import { useAuth } from '../hooks/useAuth'
import { api } from '../lib/api'
import { DEMO_CHARACTER } from '../lib/characters'
import {
  heatmapWeeks,
  lastDays,
  listSessions,
  secondsOnDay,
  streakDays,
  thisWeekSeconds,
  totalSeconds,
  totalsByCharacter,
  type StudySession,
} from '../lib/sessions'
import { syncSessions } from '../lib/sync'
import { formatDuration } from '../lib/timer'

const RANGES = [
  { days: 7, label: '7일' },
  { days: 30, label: '30일' },
] as const

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

function durationText(seconds: number): string {
  return seconds < 60 ? '0분' : formatDuration(seconds * 1000)
}

/** 좁은 화면의 막대 위에 들어갈 짧은 표기 (예: 1.5시간, 40분) */
function shortDurationText(seconds: number): string {
  if (seconds < 3600) return `${Math.floor(seconds / 60)}분`
  return `${(seconds / 3600).toFixed(1).replace(/\.0$/, '')}시간`
}

function heatLevel(seconds: number): number {
  if (seconds <= 0) return 0
  if (seconds < 30 * 60) return 1
  if (seconds < 90 * 60) return 2
  if (seconds < 180 * 60) return 3
  return 4
}

export default function StatsPage() {
  const apiStatus = useApiStatus()
  const auth = useAuth()
  // 모델이 연결돼 있고 로그인했을 때만 돌아보기를 받을 수 있다.
  const canReview = Boolean(auth.me?.user && auth.me.usage?.assistant)
  const [sessions, setSessions] = useState<StudySession[]>(() => listSessions())
  const [names, setNames] = useState<Record<string, string>>({ [DEMO_CHARACTER.id]: DEMO_CHARACTER.name })
  const [range, setRange] = useState<number>(7)
  const [today] = useState(() => new Date())

  // 서버가 켜져 있으면 다른 기기에서 공부한 기록까지 함께 보여 준다.
  useEffect(() => {
    if (apiStatus !== 'online') return
    let cancelled = false
    const load = async () => {
      await syncSessions()
      const [remote, characters] = await Promise.all([api.listSessions(), api.listCharacters()])
      if (cancelled) return
      setSessions(
        remote.map((item) => ({
          id: item.client_ref ?? item.id,
          characterId: item.character_id,
          startedAt: item.started_at,
          endedAt: item.ended_at,
          focusSeconds: item.focus_seconds,
          completed: item.completed,
        })),
      )
      setNames((prev) => ({ ...prev, ...Object.fromEntries(characters.map((c) => [c.id, c.name])) }))
    }
    load().catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [apiStatus])

  const days = useMemo(() => lastDays(sessions, range, today), [sessions, range, today])
  const maxDay = Math.max(60 * 60, ...days.map((day) => day.seconds))
  const weeks = useMemo(() => heatmapWeeks(sessions, 15, today), [sessions, today])
  const byCharacter = useMemo(() => totalsByCharacter(sessions), [sessions])
  const recent = useMemo(
    () => [...sessions].sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 8),
    [sessions],
  )
  const characterMax = byCharacter[0]?.seconds ?? 1

  if (sessions.length === 0) {
    return (
      <section className="page stats">
        <h1>공부 기록</h1>
        <div className="empty-state">
          <strong>아직 공부 기록이 없어요</strong>
          <p className="muted">집중 시간을 1분 이상 채우면 여기에 기록이 쌓여요.</p>
          <Link to="/study" className="button-primary">
            지금 시작하기
          </Link>
        </div>
      </section>
    )
  }

  return (
    <section className="page stats">
      <h1>공부 기록</h1>

      <dl className="stat-cards">
        <div>
          <dt>오늘</dt>
          <dd>{durationText(secondsOnDay(sessions, today))}</dd>
        </div>
        <div>
          <dt>이번 주</dt>
          <dd>{durationText(thisWeekSeconds(sessions, today))}</dd>
        </div>
        <div>
          <dt>연속 공부</dt>
          <dd>{streakDays(sessions, today)}일</dd>
        </div>
        <div>
          <dt>지금까지</dt>
          <dd>{durationText(totalSeconds(sessions))}</dd>
        </div>
      </dl>

      {canReview && auth.me?.user && <WeekReview key={auth.me.user.id} userId={auth.me.user.id} />}

      <section className="stat-panel">
        <header className="stat-panel-header">
          <h2>날짜별 공부 시간</h2>
          <div className="segmented" role="group" aria-label="기간">
            {RANGES.map((option) => (
              <button
                key={option.days}
                type="button"
                className={range === option.days ? 'is-active' : ''}
                onClick={() => setRange(option.days)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </header>
        <div className={`bar-chart ${range > 7 ? 'is-dense' : ''}`}>
          {days.map((day) => (
            <div key={day.key} className="bar-column" title={`${day.key} ${durationText(day.seconds)}`}>
              <span className="bar-value">
                {range === 7 && day.seconds >= 60 && (
                  <>
                    <span className="bar-value-full">{durationText(day.seconds)}</span>
                    <span className="bar-value-short">{shortDurationText(day.seconds)}</span>
                  </>
                )}
              </span>
              <span className="bar" style={{ height: `${(day.seconds / maxDay) * 100}%` }} />
              <span className="bar-label">
                {range === 7 ? WEEKDAYS[day.date.getDay()] : day.date.getDate() === 1 || day.date.getDay() === 1 ? `${day.date.getMonth() + 1}/${day.date.getDate()}` : ''}
              </span>
            </div>
          ))}
        </div>
      </section>

      <div className="stat-columns">
        <section className="stat-panel">
          <h2>공부한 날</h2>
          <div className="heatmap" role="img" aria-label="최근 15주 동안 공부한 날">
            {weeks.map((week, index) => (
              <div key={index} className="heatmap-week">
                {week.map((day, dayIndex) =>
                  day ? (
                    <span
                      key={day.key}
                      className={`heat heat-${heatLevel(day.seconds)}`}
                      title={`${day.key} ${durationText(day.seconds)}`}
                    />
                  ) : (
                    <span key={`empty-${dayIndex}`} className="heat heat-empty" />
                  ),
                )}
              </div>
            ))}
          </div>
          <div className="heatmap-legend">
            <span>적게</span>
            {[0, 1, 2, 3, 4].map((level) => (
              <span key={level} className={`heat heat-${level}`} />
            ))}
            <span>많이</span>
          </div>
        </section>

        <section className="stat-panel">
          <h2>함께한 램플링</h2>
          <ul className="character-bars">
            {byCharacter.map((item) => (
              <li key={item.characterId}>
                <span className="character-bars-name">{names[item.characterId] ?? '삭제된 캐릭터'}</span>
                <span className="character-bars-track">
                  <span style={{ width: `${(item.seconds / characterMax) * 100}%` }} />
                </span>
                <span className="character-bars-value">{durationText(item.seconds)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="stat-panel">
        <h2>최근 기록</h2>
        <ul className="recent-list">
          {recent.map((session) => {
            const start = new Date(session.startedAt)
            const end = new Date(session.endedAt)
            const time = (date: Date) =>
              `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
            return (
              <li key={session.id}>
                <span className="recent-date">
                  {start.getMonth() + 1}월 {start.getDate()}일 ({WEEKDAYS[start.getDay()]})
                </span>
                <span className="recent-time muted">
                  {time(start)} ~ {time(end)}
                </span>
                <span className="recent-character">{names[session.characterId] ?? '삭제된 캐릭터'}</span>
                <strong className="recent-duration">{durationText(session.focusSeconds)}</strong>
              </li>
            )
          })}
        </ul>
      </section>
    </section>
  )
}
