import { Check } from 'lucide-react'
import { useState } from 'react'

import type { Asset } from '../../lib/api'
import type { CreationCopy } from '../../lib/creationCopy'

interface Props {
  figures: Asset[]
  copy: CreationCopy['picture']
  pending: boolean
  onChoose: (assetId: string) => void
  onRegenerate: () => void
  onCancel?: () => void
}

export default function FigurePicker({ figures, copy, pending, onChoose, onRegenerate, onCancel }: Props) {
  // 그림이 하나뿐이면 고를 것이 없으니 처음부터 골라 둔다.
  const [picked, setPicked] = useState<string | null>(
    () => figures.find((figure) => figure.selected)?.id ?? (figures.length === 1 ? figures[0].id : null),
  )

  return (
    <div className="panel-card">
      <header className="panel-card-header">
        <h2>{copy.title}</h2>
        <p className="muted">{copy.body}</p>
      </header>

      <div className={`figure-grid ${figures.length === 1 ? 'is-single' : ''}`} role="radiogroup" aria-label={copy.groupLabel}>
        {figures.map((figure, index) => (
          <button
            key={figure.id}
            type="button"
            role="radio"
            aria-checked={picked === figure.id}
            className={`figure-option ${picked === figure.id ? 'is-active' : ''}`}
            onClick={() => setPicked(figure.id)}
          >
            <img src={figure.url} alt={copy.alt(index)} />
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
        {copy.regenerate && (
          <button type="button" className="button-secondary" disabled={pending} onClick={onRegenerate}>
            {copy.regenerate}
          </button>
        )}
        <button
          type="button"
          className="button-primary"
          disabled={pending || picked === null}
          onClick={() => picked && onChoose(picked)}
        >
          {copy.confirm}
        </button>
      </div>
    </div>
  )
}
