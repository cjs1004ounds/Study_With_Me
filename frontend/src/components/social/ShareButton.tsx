import { Check, Share2 } from 'lucide-react'
import { useState } from 'react'

import { canShare, shareLink } from '../../lib/share'

interface Props {
  title: string
  text: string
  url: string
  label?: string
}

/**
 * 휴대폰이나 컴퓨터의 공유 창을 띄워서 카카오톡, 디스코드 같은 앱으로 바로 보낸다.
 * 공유 창이 없는 브라우저에서는 보이지 않고, 옆의 복사 단추를 쓴다.
 */
export default function ShareButton({ title, text, url, label = '공유하기' }: Props) {
  const [copied, setCopied] = useState(false)
  if (!canShare()) return null
  return (
    <button
      type="button"
      className="button-primary share-button"
      onClick={() =>
        void shareLink({ title, text, url }).then((result) => {
          if (result !== 'copied') return
          setCopied(true)
          window.setTimeout(() => setCopied(false), 1800)
        })
      }
    >
      {copied ? <Check size={16} /> : <Share2 size={16} />}
      {copied ? '링크 복사함' : label}
    </button>
  )
}
