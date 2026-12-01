import { useEffect, useState } from 'react'

interface Props {
  /** 같은 문장을 다시 보여 줄 수 있도록 id를 함께 받는다. */
  message: { id: number; text: string } | null
  durationMs?: number
}

export default function SpeechBubble({ message, durationMs = 5500 }: Props) {
  return (
    <div className="speech-slot" role="status" aria-live="polite">
      {message && <Bubble key={message.id} text={message.text} durationMs={durationMs} />}
    </div>
  )
}

function Bubble({ text, durationMs }: { text: string; durationMs: number }) {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    // 한 프레임 뒤에 보여 줘야 나타나는 전환 효과가 적용된다.
    const frame = window.requestAnimationFrame(() => setVisible(true))
    const timer = window.setTimeout(() => setVisible(false), durationMs)
    return () => {
      window.cancelAnimationFrame(frame)
      window.clearTimeout(timer)
    }
  }, [durationMs])

  return <div className={`speech-bubble ${visible ? 'is-visible' : ''}`}>{text}</div>
}
