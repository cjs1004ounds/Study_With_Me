import { useState } from 'react'

import type { RoomMember } from '../../lib/api'
import { TANGERINE, type BuddyMode, type RoomLook } from '../../lib/buddy'
import { lookFromCutout } from '../../lib/characterAssets'
import { describePresence, liveTodaySeconds } from '../../lib/presence'
import { DEFAULT_ROOM, resolveTime } from '../../lib/room'
import { formatDuration } from '../../lib/timer'
import LiveRoom from '../room/LiveRoom'
import Avatar from '../social/Avatar'

interface Props {
  member: RoomMember
  now: number
  isMe: boolean
}

function modeOf(member: RoomMember): BuddyMode {
  if (member.presence.state === 'focus') return 'focus'
  if (member.presence.state === 'break') return 'break'
  return 'idle'
}

/** 공부방 한 칸. 그 사람의 책상에 램플링이 앉아 있고, 지금 상태를 아래에 보여 준다. */
export default function RoomTile({ member, now, isMe }: Props) {
  const [time] = useState(() => resolveTime('auto', new Date()))
  const look: RoomLook = lookFromCutout(member.seat?.cutout) ?? { kind: 'blob', palette: TANGERINE }
  const state = member.presence.state
  const today = member.today_seconds === null ? null : liveTodaySeconds(member.today_seconds, member.presence, now)
  return (
    <article className={`room-tile is-${state}`} aria-label={`${member.user.display_name}의 책상`}>
      <div className="room-tile-scene">
        <LiveRoom
          look={look}
          mode={modeOf(member)}
          time={time}
          weather="clear"
          wallpaper={DEFAULT_ROOM.wallpaper}
          desk={DEFAULT_ROOM.desk}
          // 자리를 비우면 스탠드를 끈다.
          lampOn={state !== 'offline'}
          decor={['plant', 'clock', 'lights']}
          progress={0.5}
          label={`${member.user.display_name}의 책상`}
          still
        />
      </div>
      <footer className="room-tile-info">
        <Avatar user={member.user} size={36} state={state} />
        <div>
          <strong>
            {member.user.display_name}
            {isMe && <span className="room-tile-me">나</span>}
            {member.is_host && <span className="room-tile-host">방장</span>}
          </strong>
          <span className="room-tile-status">
            <span>{describePresence(member.presence, now)}</span>
            {today !== null && <span>오늘 {today < 60 ? '0분' : formatDuration(today * 1000)}</span>}
          </span>
        </div>
      </footer>
    </article>
  )
}
