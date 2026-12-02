import { SendHorizontal } from 'lucide-react'
import { useState, type FormEvent } from 'react'

import { josa } from '../../lib/korean'

interface Props {
  name: string
  /** 말을 보낸다. 실패하면 사용자에게 보여 줄 문구를 담아 던진다. */
  onSend: (text: string) => Promise<void>
}

export const MAX_TALK_LENGTH = 200

/** 대화 기록 아래에서 캐릭터에게 말을 거는 입력창 */
export default function TalkInput({ name, onSend }: Props) {
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const message = text.trim()
    if (!message || sending) return
    setSending(true)
    setError('')
    setText('')
    try {
      await onSend(message)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '말을 전하지 못했어요. 잠시 후 다시 해 주세요.')
    } finally {
      setSending(false)
    }
  }

  return (
    <form className="talk-form" onSubmit={(event) => void submit(event)}>
      {sending && (
        <p className="talk-waiting" role="status">
          {josa(name, '이', '가')} 생각하고 있어요
          <span className="talk-dots" aria-hidden="true" />
        </p>
      )}
      {error && (
        <p className="talk-error" role="alert">
          {error}
        </p>
      )}
      <div className="talk-form-row">
        <input
          className="task-input"
          value={text}
          maxLength={MAX_TALK_LENGTH}
          onChange={(event) => setText(event.target.value)}
          placeholder={`${name}에게 말 걸기`}
          aria-label={`${name}에게 말 걸기`}
        />
        <button type="submit" className="talk-send" disabled={sending || !text.trim()} aria-label="보내기">
          <SendHorizontal size={17} />
        </button>
      </div>
      <p className="talk-note">한두 마디로 짧게 답해요. 사람이 아니라 AI가 쓰는 말이에요.</p>
    </form>
  )
}
