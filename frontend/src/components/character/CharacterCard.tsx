import { Settings2 } from 'lucide-react'
import { Link } from 'react-router-dom'

import type { CharacterStatus } from '../../lib/api'
import { BUSY_STATUSES, STATUS_LABEL } from '../../lib/characterAssets'

interface Props {
  to: string
  manageTo?: string
  name: string
  image?: string
  caption?: string
  status: CharacterStatus
}

export default function CharacterCard({ to, manageTo, name, image, caption, status }: Props) {
  const ready = status === 'ready'
  const busy = BUSY_STATUSES.includes(status)

  return (
    <article className="character-card">
      <Link to={to} className="character-card-link">
        <div className={`character-card-media ${ready ? '' : 'is-source'}`}>
          {image ? <img src={image} alt="" loading="lazy" /> : <div className="character-card-empty" />}
          {!ready && (
            <span className={`status-badge ${busy ? 'is-busy' : ''} ${status === 'failed' ? 'is-error' : ''}`}>
              {STATUS_LABEL[status]}
            </span>
          )}
        </div>
        <div className="character-card-body">
          <strong>{name}</strong>
          <span className="muted">{caption ?? (ready ? '같이 공부하기' : '이어서 만들기')}</span>
        </div>
      </Link>
      {manageTo && ready && (
        <Link to={manageTo} className="character-card-manage" aria-label={`${name} 관리`} title="관리">
          <Settings2 size={16} />
        </Link>
      )}
    </article>
  )
}
