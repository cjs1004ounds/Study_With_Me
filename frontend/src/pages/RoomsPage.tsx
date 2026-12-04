import { Plus, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'

import Avatar from '../components/social/Avatar'
import SocialTabs from '../components/social/SocialTabs'
import { useAuth } from '../hooks/useAuth'
import { api, ApiError, type RoomSummary } from '../lib/api'

export default function RoomsPage() {
  const { status, me } = useAuth()
  const navigate = useNavigate()
  const [rooms, setRooms] = useState<RoomSummary[] | null>(null)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const user = me?.user

  useEffect(() => {
    if (!user) return
    let cancelled = false
    api
      .listRooms()
      .then((list) => {
        if (!cancelled) setRooms(list)
      })
      .catch((caught: Error) => {
        if (!cancelled) setError(caught.message)
      })
    return () => {
      cancelled = true
    }
  }, [user])

  if (status === 'loading') return null
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent('/rooms')}`} replace />

  const create = async () => {
    setCreating(true)
    setError(null)
    try {
      const room = await api.createRoom(name.trim())
      navigate(`/rooms/${room.id}`)
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : '공부방을 만들지 못했어요.')
      setCreating(false)
    }
  }

  return (
    <section className="page rooms-page">
      <h1>공부방</h1>
      <SocialTabs />
      <p className="muted">
        친구와 같이 들어가서 서로 공부 중인지 볼 수 있는 방이에요. 초대 링크로 신청하고, 방장이 수락해야 들어올 수
        있어요. 한 방에 4명까지 들어와요.
      </p>
      {error && <p className="notice is-error">{error}</p>}

      <form
        className="panel-card room-create"
        onSubmit={(event) => {
          event.preventDefault()
          if (name.trim()) void create()
        }}
      >
        <label htmlFor="room-name">
          <strong>새 공부방</strong>
        </label>
        <div className="room-create-row">
          <input
            id="room-name"
            className="text-input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="예) 기말고사 같이 달리기"
            maxLength={30}
          />
          <button type="submit" className="button-primary" disabled={!name.trim() || creating}>
            <Plus size={18} />
            만들기
          </button>
        </div>
      </form>

      {rooms && rooms.length === 0 && (
        <p className="empty-state">아직 들어간 공부방이 없어요. 방을 만들거나 친구에게 초대 링크를 받아 보세요.</p>
      )}
      <ul className="room-list">
        {rooms?.map((room) => (
          <li key={room.id}>
            <Link to={`/rooms/${room.id}`} className="room-card">
              <div className="room-card-head">
                <strong>{room.name}</strong>
                {room.requests > 0 && <span className="nav-badge">{room.requests}</span>}
              </div>
              {room.my_status === 'pending' ? (
                <span className="muted small">{room.host.display_name}님이 수락하기를 기다리고 있어요</span>
              ) : (
                <>
                  <div className="room-card-people" aria-label={`${room.members.length}명`}>
                    {room.members.map((member) => (
                      <Avatar key={member.id} user={member} size={32} />
                    ))}
                  </div>
                  <span className="room-card-meta">
                    <Users size={14} aria-hidden="true" />
                    {room.members.length}/{room.size}명
                    {room.studying > 0 && <span className="room-card-studying">{room.studying}명 집중 중</span>}
                  </span>
                </>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
