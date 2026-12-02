import { Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'

import { groupTalkByDay, talkTime, type TalkEntry } from '../../lib/talk'

interface Props {
  name: string
  entries: TalkEntry[]
  /** 패널이 열려 있을 때만 맨 아래로 내려 준다. */
  open: boolean
  onClear: () => void
  /** 기록 아래에 붙이는 것 (예: 말 걸기 입력창) */
  footer?: ReactNode
}

/** 캐릭터와 주고받은 말을 날짜별로 모아 보여 준다. */
export default function TalkPanel({ name, entries, open, onClear, footer }: Props) {
  const endRef = useRef<HTMLDivElement>(null)
  const [today] = useState(() => new Date())

  // 열 때와 새 말이 올 때 가장 최근 말이 보이게 한다.
  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ block: 'end' })
  }, [open, entries.length])

  const days = groupTalkByDay(entries, today)

  return (
    <div className="talk">
      {entries.length === 0 ? (
        <p className="talk-empty">
          아직 나눈 말이 없어요.
          <br />
          공부를 시작하면 {name}의 말이 여기에 모여요.
        </p>
      ) : (
        <div className="talk-days">
          {days.map((day) => (
            <section key={`${day.label}-${day.entries[0].id}`} className="talk-day">
              <h3 className="talk-day-label">{day.label}</h3>
              <ol className="talk-list">
                {day.entries.map((entry) => (
                  <li key={entry.id} className={`talk-line is-${entry.from}`}>
                    <p>{entry.text}</p>
                    <time dateTime={entry.at}>{talkTime(entry.at)}</time>
                  </li>
                ))}
              </ol>
            </section>
          ))}
          <div ref={endRef} />
        </div>
      )}

      {footer}

      {entries.length > 0 && (
        <button type="button" className="talk-clear" onClick={onClear}>
          <Trash2 size={14} />
          기록 지우기
        </button>
      )}
    </div>
  )
}
