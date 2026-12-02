import { Settings2 } from 'lucide-react'
import { Link } from 'react-router-dom'

import { useAuth } from '../../hooks/useAuth'
import type { CharacterStatus } from '../../lib/api'
import type { RoomLook } from '../../lib/buddy'
import { BUSY_STATUSES } from '../../lib/characterAssets'
import { creationCopy } from '../../lib/creationCopy'
import RoomThumb from '../room/RoomThumb'

interface Props {
  to: string
  manageTo?: string
  name: string
  image?: string
  caption?: string
  status: CharacterStatus
  /** 방 장면에 앉힐 수 있는 캐릭터면 방 그림으로 보여 준다. */
  look?: RoomLook
}

export default function CharacterCard({ to, manageTo, name, image, caption, status, look }: Props) {
  const { me } = useAuth()
  const statusLabel = creationCopy(me?.usage?.source_kind).status[status]
  const ready = status === 'ready'
  const busy = BUSY_STATUSES.includes(status)

  return (
    <article className="character-card">
      <Link to={to} className="character-card-link">
        <div className={`character-card-media ${ready ? '' : 'is-source'}`}>
          {ready && look ? (
            <RoomThumb look={look} name={name} />
          ) : image ? (
            <img src={image} alt="" loading="lazy" />
          ) : (
            <div className="character-card-empty" />
          )}
          {!ready && (
            <span className={`status-badge ${busy ? 'is-busy' : ''} ${status === 'failed' ? 'is-error' : ''}`}>
              {statusLabel}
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
