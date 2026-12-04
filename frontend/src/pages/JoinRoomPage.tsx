import { DoorOpen } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'

import Avatar from '../components/social/Avatar'
import { useAuth } from '../hooks/useAuth'
import { api, ApiError, type RoomPreview } from '../lib/api'

/** 공부방 초대 링크로 들어오는 화면. 신청하면 방장이 수락할 때까지 기다린다. */
export default function JoinRoomPage() {
  const { token = '' } = useParams()
  const { status, me } = useAuth()
  const navigate = useNavigate()
  const [room, setRoom] = useState<RoomPreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const user = me?.user

  useEffect(() => {
    if (!user) return
    let cancelled = false
    api
      .previewRoomInvite(token)
      .then((preview) => {
        if (cancelled) return
        if (preview.my_status === 'member') navigate(`/rooms/${preview.id}`, { replace: true })
        else setRoom(preview)
      })
      .catch((caught: Error) => {
        if (!cancelled) setError(caught instanceof ApiError ? caught.message : '초대 링크를 열지 못했어요.')
      })
    return () => {
      cancelled = true
    }
  }, [user, token, navigate])

  if (status === 'loading') return null
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(`/rooms/join/${token}`)}`} replace />

  const join = async () => {
    setSending(true)
    setError(null)
    try {
      setRoom(await api.requestRoomJoin(token))
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : '신청하지 못했어요.')
    } finally {
      setSending(false)
    }
  }

  return (
    <section className="page add-friend-page">
      <div className="panel-card add-friend-card">
        {room ? (
          <>
            <Avatar user={room.host} size={80} />
            <p className="muted">{room.host.display_name}님의 공부방</p>
            <h1>{room.name}</h1>
            <p className="muted">
              지금 {room.member_count}/{room.size}명
            </p>
            {room.my_status === 'pending' ? (
              <>
                <p className="notice">신청했어요. 방장이 수락하면 들어갈 수 있어요.</p>
                <Link to={`/rooms/${room.id}`} className="button-secondary">
                  기다리는 화면으로
                </Link>
              </>
            ) : (
              <button
                type="button"
                className="button-primary"
                disabled={sending || room.member_count >= room.size}
                onClick={() => void join()}
              >
                <DoorOpen size={18} />
                {room.member_count >= room.size ? '방이 다 찼어요' : '들어가기 신청'}
              </button>
            )}
          </>
        ) : (
          !error && <p className="muted">공부방을 찾는 중이에요.</p>
        )}
        {error && <p className="notice is-error">{error}</p>}
        <Link to="/rooms" className="back-link">
          공부방 목록
        </Link>
      </div>
    </section>
  )
}
