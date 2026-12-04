import type { PublicUser, PresenceState } from '../../lib/api'
import { DEMO_CHARACTER } from '../../lib/characters'

interface Props {
  user: Pick<PublicUser, 'display_name' | 'avatar'>
  size?: number
  /** 넘기면 오른쪽 아래에 지금 상태를 작은 불빛으로 보여 준다. */
  state?: PresenceState
}

/** 대표 램플링 얼굴. 정하지 않았으면 귤이로 보인다. */
export default function Avatar({ user, size = 48, state }: Props) {
  const src = user.avatar?.icon_url ?? DEMO_CHARACTER.icon
  return (
    <span className="avatar" style={{ width: size, height: size }}>
      <img src={src} alt="" width={size} height={size} loading="lazy" />
      {state && <span className={`avatar-state is-${state}`} aria-hidden="true" />}
    </span>
  )
}
