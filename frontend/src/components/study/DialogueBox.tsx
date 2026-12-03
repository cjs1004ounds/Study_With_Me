import { History, Reply } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import type { TalkMessage } from '../../hooks/useTalk'

interface Props {
  name: string
  /** 같은 문장을 다시 보여 줄 수 있도록 id를 함께 받는다. */
  message: TalkMessage | null
  onOpenLog: () => void
  /** 캐릭터에게 말을 걸 수 있을 때만 준다. 대화 기록을 열고 바로 쓸 수 있게 한다. */
  onReply?: () => void
}

/** 글자 하나가 나오는 간격 */
const TYPE_MS = 36
/** 다 나온 뒤에 떠 있는 시간. 글이 길수록 조금 더 둔다. */
const lingerMs = (length: number) => 4500 + Math.min(4000, length * 70)

/** 캐릭터가 하는 말을 화면 아래쪽에 이름표가 달린 대화창으로 보여 준다. */
export default function DialogueBox({ name, message, onOpenLog, onReply }: Props) {
  return (
    <div className="dialogue-slot">
      {/* 화면을 읽어 주는 도구에는 글자가 다 나온 문장을 한 번에 알려 준다. */}
      <span className="sr-only" role="status" aria-live="polite">
        {message ? `${name}: ${message.text}` : ''}
      </span>
      {message && <Line key={message.id} name={name} text={message.text} onOpenLog={onOpenLog} onReply={onReply} />}
      {/* 좁은 화면에는 위쪽에 단추를 둘 자리가 없어서 여기에 둔다. */}
      <button type="button" className="glass-button dialogue-handle" onClick={onOpenLog} aria-label="대화 기록">
        <History size={16} />
      </button>
    </div>
  )
}

function Line({ name, text, onOpenLog, onReply }: { name: string; text: string; onOpenLog: () => void; onReply?: () => void }) {
  const letters = useMemo(() => Array.from(text), [text])
  const still = useMemo(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false, [])
  const [shown, setShown] = useState(still ? letters.length : 0)
  const [visible, setVisible] = useState(false)
  const done = shown >= letters.length

  useEffect(() => {
    // 한 프레임 뒤에 보여 줘야 나타나는 전환 효과가 적용된다.
    const frame = window.requestAnimationFrame(() => setVisible(true))
    return () => window.cancelAnimationFrame(frame)
  }, [])

  useEffect(() => {
    if (done) {
      const timer = window.setTimeout(() => setVisible(false), lingerMs(letters.length))
      return () => window.clearTimeout(timer)
    }
    const timer = window.setTimeout(() => setShown((count) => count + 1), TYPE_MS)
    return () => window.clearTimeout(timer)
  }, [done, shown, letters.length])

  // 누르면 글자가 다 나오고, 한 번 더 누르면 닫힌다.
  const advance = () => {
    if (done) setVisible(false)
    else setShown(letters.length)
  }

  return (
    <div className={`dialogue ${visible ? 'is-visible' : ''}`} aria-hidden={!visible}>
      {/* 한 자씩 나오는 글자는 읽어 주는 도구에서 숨긴다. 문장은 위에서 한 번에 알려 준다. 단추는 읽히게 둔다. */}
      <span className="dialogue-name" aria-hidden="true">
        {name}
      </span>
      <button
        type="button"
        className="dialogue-text"
        onClick={advance}
        tabIndex={visible ? 0 : -1}
        aria-label={done ? '대화창 닫기' : '글자 다 보기'}
      >
        <span aria-hidden="true">{letters.slice(0, shown).join('')}</span>
        {/* 아직 나오지 않은 글자도 자리를 차지하게 해서 상자 크기가 바뀌지 않게 한다. */}
        <span className="dialogue-rest" aria-hidden="true">
          {letters.slice(shown).join('')}
        </span>
        <span className={`dialogue-next ${done ? 'is-on' : ''}`} aria-hidden="true" />
      </button>
      {onReply && (
        <button
          type="button"
          className="dialogue-log dialogue-reply"
          onClick={onReply}
          tabIndex={visible ? 0 : -1}
          title="말 걸기"
          aria-label="말 걸기"
        >
          <Reply size={15} />
        </button>
      )}
      <button
        type="button"
        className="dialogue-log"
        onClick={onOpenLog}
        tabIndex={visible ? 0 : -1}
        title="대화 기록 (L)"
        aria-label="대화 기록"
      >
        <History size={15} />
      </button>
    </div>
  )
}
