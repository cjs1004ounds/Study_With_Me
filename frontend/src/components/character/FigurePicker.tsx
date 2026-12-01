import { Check } from 'lucide-react'
import { useState } from 'react'

import type { Asset } from '../../lib/api'

interface Props {
  figures: Asset[]
  pending: boolean
  onChoose: (assetId: string) => void
  onRegenerate: () => void
  onCancel?: () => void
}

export default function FigurePicker({ figures, pending, onChoose, onRegenerate, onCancel }: Props) {
  const [picked, setPicked] = useState<string | null>(() => figures.find((figure) => figure.selected)?.id ?? null)

  return (
    <div className="panel-card">
      <header className="panel-card-header">
        <h2>마음에 드는 피규어를 골라 주세요</h2>
        <p className="muted">고른 모습 그대로 공부하는 영상과 쉬는 영상을 만들어요.</p>
      </header>

      <div className="figure-grid" role="radiogroup" aria-label="피규어 후보">
        {figures.map((figure, index) => (
          <button
            key={figure.id}
            type="button"
            role="radio"
            aria-checked={picked === figure.id}
            className={`figure-option ${picked === figure.id ? 'is-active' : ''}`}
            onClick={() => setPicked(figure.id)}
          >
            <img src={figure.url} alt={`피규어 후보 ${index + 1}`} />
            {picked === figure.id && (
              <span className="figure-check">
                <Check size={16} />
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="form-actions">
        {onCancel && (
          <button type="button" className="button-ghost" onClick={onCancel}>
            취소
          </button>
        )}
        <button type="button" className="button-secondary" disabled={pending} onClick={onRegenerate}>
          후보 다시 만들기
        </button>
        <button
          type="button"
          className="button-primary"
          disabled={pending || picked === null}
          onClick={() => picked && onChoose(picked)}
        >
          이 모습으로 영상 만들기
        </button>
      </div>
    </div>
  )
}
