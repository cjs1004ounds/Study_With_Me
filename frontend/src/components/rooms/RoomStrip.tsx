import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { api, ApiError, type Room } from '../../lib/api'
import { describePresence } from '../../lib/presence'
import { activeRoomId, setActiveRoomId } from '../../lib/social'
import Avatar from '../social/Avatar'

// 공부 화면에서는 공부방을 조금 느긋하게 다시 받아 온다.
const REFRESH_MS = 20_000

/** 공부 화면 위쪽에 같이 들어간 공부방 사람들을 작게 보여 준다. */
export default function RoomStrip({ userId }: { userId: string }) {
  const [roomId, setRoomId] = useState(() => activeRoomId())
  const [room, setRoom] = useState<Room | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!roomId) return
    let cancelled = false
    const load = () =>
      api
        .getRoom(roomId)
        .then((next) => {
          if (cancelled) return
          if (next.my_status !== 'member') throw new ApiError(404, '')
          setRoom(next)
          setNow(Date.now())
        })
        .catch((caught: unknown) => {
          // 방이 닫혔거나 내보내졌으면 더 보여 주지 않는다.
          if (!cancelled && caught instanceof ApiError && caught.status === 404) {
            setActiveRoomId(null)
            setRoomId(null)
          }
        })
    void load()
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load()
    }, REFRESH_MS)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [roomId])

  if (!roomId || !room) return null
  const others = room.members.filter((member) => member.user.id !== userId)

  return (
    <div className="room-strip">
      <Link to={`/rooms/${room.id}`} className="room-strip-link" title={`${room.name} 크게 보기`}>
        <span className="room-strip-name">{room.name}</span>
        <span className="room-strip-people">
          {others.length === 0 ? (
            <span className="room-strip-alone">아직 혼자예요</span>
          ) : (
            others.map((member) => (
              <span
                key={member.user.id}
                className="room-strip-person"
                title={`${member.user.display_name}: ${describePresence(member.presence, now)}`}
              >
                <Avatar user={member.user} size={30} state={member.presence.state} />
              </span>
            ))
          )}
        </span>
      </Link>
      <button
        type="button"
        className="room-strip-close"
        aria-label="공부방 숨기기"
        onClick={() => {
          setActiveRoomId(null)
          setRoomId(null)
        }}
      >
        <X size={14} />
      </button>
    </div>
  )
}
