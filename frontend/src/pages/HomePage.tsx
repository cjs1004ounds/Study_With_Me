import { Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import CharacterCard from '../components/character/CharacterCard'
import { useApiStatus } from '../hooks/useApiStatus'
import { remainingCreations, useAuth } from '../hooks/useAuth'
import { api, type CharacterSummary } from '../lib/api'
import { lookFromCutout } from '../lib/characterAssets'
import { DEMO_CHARACTER } from '../lib/characters'
import { listSessions, secondsOnDay, streakDays } from '../lib/sessions'
import { syncSessions } from '../lib/sync'
import { formatDuration } from '../lib/timer'

function greeting(hour: number): string {
  if (hour < 5) return '늦은 시간까지 수고가 많아요'
  if (hour < 11) return '좋은 아침이에요'
  if (hour < 17) return '좋은 오후예요'
  if (hour < 21) return '좋은 저녁이에요'
  return '오늘 하루도 고생 많았어요'
}

export default function HomePage() {
  const apiStatus = useApiStatus()
  const { me } = useAuth()
  const user = me?.user
  const remaining = remainingCreations(me)
  const [characters, setCharacters] = useState<CharacterSummary[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [now] = useState(() => new Date())
  const [sessions] = useState(() => listSessions())

  useEffect(() => {
    if (apiStatus !== 'online' || !user) return
    let cancelled = false
    api
      .listCharacters()
      .then((list) => {
        if (!cancelled) setCharacters(list)
      })
      .catch((error: Error) => {
        if (!cancelled) setLoadError(error.message)
      })
    void syncSessions()
    return () => {
      cancelled = true
    }
  }, [apiStatus, user])

  const todaySeconds = secondsOnDay(sessions, now)
  const streak = streakDays(sessions, now)

  return (
    <section className="page home">
      <header className="home-hero">
        <div>
          <p className="home-eyebrow">{greeting(now.getHours())}</p>
          <h1>오늘은 누구와 공부할까요?</h1>
        </div>
        <dl className="home-stats">
          <div>
            <dt>오늘 공부</dt>
            <dd>{todaySeconds < 60 ? '0분' : formatDuration(todaySeconds * 1000)}</dd>
          </div>
          <div>
            <dt>연속 공부</dt>
            <dd>{streak}일</dd>
          </div>
        </dl>
      </header>

      {apiStatus === 'offline' && (
        <p className="notice">
          서버에 연결되지 않아 기본 캐릭터만 사용할 수 있어요. 공부 기록은 이 브라우저에 저장되고, 서버가 연결되면
          자동으로 올라갑니다.
        </p>
      )}
      {loadError && <p className="notice is-error">{loadError}</p>}

      <div className="character-grid">
        <CharacterCard
          to="/study"
          name={DEMO_CHARACTER.name}
          image={DEMO_CHARACTER.poster}
          look={DEMO_CHARACTER.look}
          caption="기본 캐릭터"
          status="ready"
        />
        {(user ? characters : []).map((character) => (
          <CharacterCard
            key={character.id}
            to={character.status === 'ready' ? `/study/${character.id}` : `/characters/${character.id}`}
            manageTo={`/characters/${character.id}`}
            name={character.name}
            image={character.poster_url ?? undefined}
            look={lookFromCutout(character.cutout)}
            status={character.status}
          />
        ))}
        {apiStatus === 'online' &&
          (user ? (
            <Link to="/characters/new" className={`character-card is-new ${remaining === 0 ? 'is-spent' : ''}`}>
              <span className="character-card-plus">
                <Plus size={28} />
              </span>
              <strong>새 캐릭터 만들기</strong>
              <span className="muted">
                {remaining > 0 ? `오늘 ${remaining}개 더 만들 수 있어요` : '오늘은 다 만들었어요. 내일 또 만들어요'}
              </span>
            </Link>
          ) : (
            <Link to="/login?next=/characters/new" className="character-card is-new">
              <span className="character-card-plus">
                <Plus size={28} />
              </span>
              <strong>내 캐릭터 만들기</strong>
              <span className="muted">로그인하면 좋아하는 캐릭터와 같이 공부할 수 있어요</span>
            </Link>
          ))}
      </div>
    </section>
  )
}
