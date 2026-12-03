import { useState } from 'react'

import { api } from '../../lib/api'
import { josa } from '../../lib/korean'
import { dayKey } from '../../lib/sessions'
import { loadJSON, saveJSON } from '../../lib/storage'

interface Saved {
  /** 받은 날 (YYYY-MM-DD). 하루에 한 번만 받는다. */
  day: string
  text: string
  name: string
}

/** 한 브라우저를 여러 사람이 쓸 수 있어서 사용자마다 따로 남긴다. */
const keyFor = (userId: string) => `stats.review.${userId}`

/** 같이 공부한 캐릭터가 지난 일주일을 짧게 돌아봐 준다. 하루에 한 번 받고, 받은 글은 브라우저에 남긴다. */
export default function WeekReview({ userId }: { userId: string }) {
  const [today] = useState(() => dayKey(new Date()))
  const [saved, setSaved] = useState<Saved | null>(() => {
    const stored = loadJSON<Saved | null>(keyFor(userId), null)
    return stored && stored.day === today && stored.text ? stored : null
  })
  const [status, setStatus] = useState<'idle' | 'loading' | 'empty'>('idle')

  const ask = async () => {
    setStatus('loading')
    try {
      const result = await api.weekReview(Intl.DateTimeFormat().resolvedOptions().timeZone)
      if (!result.text) {
        setStatus('empty')
        return
      }
      const next = { day: today, text: result.text, name: result.character_name ?? '램플링' }
      saveJSON(keyFor(userId), next)
      setSaved(next)
      setStatus('idle')
    } catch {
      setStatus('empty')
    }
  }

  return (
    <section className="stat-panel week-review">
      <header className="stat-panel-header">
        <h2>지난 일주일 돌아보기</h2>
        {!saved && (
          <button type="button" className="button-secondary" onClick={() => void ask()} disabled={status === 'loading'}>
            {status === 'loading' ? '쓰는 중이에요' : '돌아보기 받기'}
          </button>
        )}
      </header>
      {saved ? (
        <figure className="week-review-note">
          <blockquote>{saved.text}</blockquote>
          <figcaption>{josa(saved.name, '이', '가')} 썼어요. AI가 기록을 보고 쓴 글이에요.</figcaption>
        </figure>
      ) : (
        <p className="muted">
          {status === 'empty'
            ? '지금은 돌아보기를 받지 못했어요. 잠시 후에 다시 해 주세요.'
            : '같이 공부한 램플링이 지난 7일의 기록을 보고 짧게 이야기해 줘요. 하루에 한 번 받을 수 있어요.'}
        </p>
      )}
    </section>
  )
}
