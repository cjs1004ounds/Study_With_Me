import { SendHorizontal } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'

import { josa } from '../../lib/korean'
import { MAX_TALK_LENGTH } from '../../lib/talk'

interface Props {
  name: string
  /** 말을 보낸다. 실패하면 사용자에게 보여 줄 문구를 담아 던진다. */
  onSend: (text: string) => Promise<void>
  /** 직접 쓰지 않고 눌러서 보낼 수 있는 말 */
  prompts?: string[]
  /** 값이 바뀌면 입력창으로 초점을 옮긴다. (말 걸기 단추를 눌렀을 때) */
  focusToken?: number
}

/** 대화 기록 아래에서 캐릭터에게 말을 거는 입력창 */
export default function TalkInput({ name, onSend, prompts = [], focusToken = 0 }: Props) {
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (focusToken === 0) return
    // 패널이 열리는 움직임이 끝난 뒤에 옮겨야 화면이 튀지 않는다.
    const timer = window.setTimeout(() => inputRef.current?.focus(), 200)
    return () => window.clearTimeout(timer)
  }, [focusToken])

  const send = async (message: string) => {
    if (!message || sending) return
    setSending(true)
    setError('')
    try {
      await onSend(message)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '말을 전하지 못했어요. 잠시 후 다시 해 주세요.')
    } finally {
      setSending(false)
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const message = text.trim()
    if (!message || sending) return
    setText('')
    void send(message)
  }

  return (
    <form className="talk-form" onSubmit={submit}>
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
      {prompts.length > 0 && !sending && (
        <div className="chip-row talk-prompts" role="group" aria-label="바로 보낼 수 있는 말">
          {prompts.map((prompt) => (
            <button key={prompt} type="button" className="chip" onClick={() => void send(prompt)}>
              {prompt}
            </button>
          ))}
        </div>
      )}
      <div className="talk-form-row">
        <input
          ref={inputRef}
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
