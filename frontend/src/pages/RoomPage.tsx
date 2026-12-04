import { Check, Copy, DoorOpen, Link2Off, Play, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'

import RoomTile from '../components/rooms/RoomTile'
import Avatar from '../components/social/Avatar'
import ShareButton from '../components/social/ShareButton'
import { useAuth } from '../hooks/useAuth'
import { api, ApiError, type Room } from '../lib/api'
import { roomLink, setActiveRoomId, timeAgo, timeLeft } from '../lib/social'

// 방 안의 상태는 이 간격으로 다시 받아 온다.
const REFRESH_MS = 15_000

export default function RoomPage() {
  const { roomId = '' } = useParams()
  const { status, me } = useAuth()
  const navigate = useNavigate()
  const [room, setRoom] = useState<Room | null>(null)
  const [missing, setMissing] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [confirm, setConfirm] = useState<'leave' | 'close' | { kick: string } | null>(null)
  const user = me?.user

  useEffect(() => {
    if (!user) return
    let cancelled = false
    const load = () =>
      api
        .getRoom(roomId)
        .then((next) => {
          if (cancelled) return
          setRoom(next)
          setNow(Date.now())
        })
        .catch((caught: unknown) => {
          if (cancelled) return
          if (caught instanceof ApiError && caught.status === 404) setMissing(true)
          else if (caught instanceof Error) setError(caught.message)
        })
    void load()
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load()
    }, REFRESH_MS)
    // 다른 앱이나 탭에 갔다가 돌아오면 바로 다시 받아 온다.
    const back = () => {
      if (document.visibilityState === 'visible') void load()
    }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('focus', back)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', back)
      window.removeEventListener('focus', back)
    }
  }, [user, roomId])

  if (status === 'loading') return null
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(`/rooms/${roomId}`)}`} replace />
  if (missing) {
    return (
      <section className="page">
        <p className="notice">공부방을 찾을 수 없어요. 방이 닫혔거나 방에서 나왔을 수 있어요.</p>
        <Link to="/rooms" className="back-link">
          공부방 목록
        </Link>
      </section>
    )
  }
  if (!room) return error ? <p className="notice is-error">{error}</p> : null

  const isHost = room.host_id === user.id
  const run = async (action: () => Promise<Room | void>) => {
    setError(null)
    try {
      const next = await action()
      if (next) setRoom(next)
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : '처리하지 못했어요.')
    }
  }

  const leave = async () => {
    try {
      if (confirm === 'close') await api.closeRoom(room.id)
      else await api.leaveRoom(room.id)
      setActiveRoomId(null)
      navigate('/rooms', { replace: true })
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : '처리하지 못했어요.')
    }
  }

  if (room.my_status === 'pending') {
    return (
      <section className="page room-page">
        <Link to="/rooms" className="back-link">
          공부방 목록
        </Link>
        <div className="panel-card room-waiting">
          <h1>{room.name}</h1>
          <p className="muted">방장이 수락하면 들어갈 수 있어요. 수락되면 이 화면이 바로 바뀌어요.</p>
          <button type="button" className="button-secondary" onClick={() => void leave()}>
            신청 취소
          </button>
        </div>
      </section>
    )
  }

  const mine = room.members.find((member) => member.user.id === user.id)
  const studyPath = mine?.seat ? `/study/${mine.seat.character_id}` : '/study'
  const empty = Math.max(0, room.size - room.members.length)
  const copy = async () => {
    if (!room.invite) return
    try {
      await navigator.clipboard.writeText(roomLink(room.invite.token))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setError('복사하지 못했어요.')
    }
  }

  return (
    <section className="page room-page">
      <Link to="/rooms" className="back-link">
        공부방 목록
      </Link>
      <header className="room-page-head">
        <div>
          <h1>{room.name}</h1>
          <p className="muted small">
            {room.members.length}/{room.size}명, {room.members.filter((m) => m.presence.state === 'focus').length}명
            집중 중
          </p>
        </div>
        <button
          type="button"
          className="button-primary"
          onClick={() => {
            setActiveRoomId(room.id)
            navigate(studyPath)
          }}
        >
          <Play size={18} />
          여기서 공부하기
        </button>
      </header>
      {error && <p className="notice is-error">{error}</p>}

      <div className="room-grid">
        {room.members.map((member) => (
          <RoomTile key={member.user.id} member={member} now={now} isMe={member.user.id === user.id} />
        ))}
        {Array.from({ length: empty }, (_, index) => (
          <div key={`empty-${index}`} className="room-tile is-empty">
            <span>빈 자리</span>
            {isHost && <span className="muted small">초대 링크를 보내 친구를 불러 보세요</span>}
          </div>
        ))}
      </div>

      {isHost && (
        <div className="room-manage">
          <section className="panel-card" aria-labelledby="room-invite-title">
            <h2 id="room-invite-title">초대 링크</h2>
            {room.invite ? (
              <>
                <p className="muted small">
                  링크를 받은 사람이 신청하면 아래에서 수락해 주세요. 이 링크는 {timeLeft(room.invite.expires_at, now)}{' '}
                  만료돼요.
                </p>
                <div className="room-invite-actions">
                  <ShareButton
                    title="램플링 공부방 초대"
                    text={`램플링 공부방 "${room.name}"에서 같이 공부해요. 링크를 열고 들어가기 신청을 누르면 돼요.`}
                    url={roomLink(room.invite.token)}
                    label="초대 링크 보내기"
                  />
                  <button type="button" className="button-secondary" onClick={() => void copy()}>
                    {copied ? <Check size={16} /> : <Copy size={16} />}
                    {copied ? '링크 복사함' : '링크 복사'}
                  </button>
                  <button
                    type="button"
                    className="button-ghost"
                    onClick={() => void run(() => api.renewRoomInvite(room.id))}
                  >
                    <RefreshCw size={16} />
                    새로 만들기
                  </button>
                  <button
                    type="button"
                    className="button-ghost"
                    onClick={() => void run(() => api.closeRoomInvite(room.id))}
                  >
                    <Link2Off size={16} />
                    링크 닫기
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="muted small">지금은 링크로 신청할 수 없어요.</p>
                <button
                  type="button"
                  className="button-secondary"
                  onClick={() => void run(() => api.renewRoomInvite(room.id))}
                >
                  새 링크 만들기
                </button>
              </>
            )}
          </section>

          <section className="panel-card" aria-labelledby="room-requests-title">
            <h2 id="room-requests-title">들어오고 싶은 사람</h2>
            {room.requests.length === 0 ? (
              <p className="muted small">아직 신청이 없어요.</p>
            ) : (
              <ul className="request-list">
                {room.requests.map((item) => (
                  <li key={item.user.id}>
                    <Avatar user={item.user} size={40} />
                    <strong>{item.user.display_name}</strong>
                    <span className="muted small">{timeAgo(item.created_at, now)}</span>
                    <button
                      type="button"
                      className="button-primary"
                      disabled={empty === 0}
                      onClick={() => void run(() => api.approveRoomMember(room.id, item.user.id))}
                    >
                      수락
                    </button>
                    <button
                      type="button"
                      className="button-ghost"
                      onClick={() => void run(() => api.removeRoomMember(room.id, item.user.id))}
                    >
                      거절
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {empty === 0 && room.requests.length > 0 && <p className="muted small">방이 다 차서 수락할 수 없어요.</p>}
          </section>
        </div>
      )}

      <section className="room-footer">
        {isHost &&
          room.members
            .filter((member) => member.user.id !== user.id)
            .map((member) =>
              typeof confirm === 'object' && confirm?.kick === member.user.id ? (
                <span key={member.user.id} className="room-confirm">
                  {member.user.display_name}님을 내보낼까요?
                  <button
                    type="button"
                    className="button-ghost is-danger"
                    onClick={() => {
                      setConfirm(null)
                      void run(() => api.removeRoomMember(room.id, member.user.id))
                    }}
                  >
                    내보내기
                  </button>
                  <button type="button" className="button-ghost" onClick={() => setConfirm(null)}>
                    취소
                  </button>
                </span>
              ) : (
                <button
                  key={member.user.id}
                  type="button"
                  className="button-ghost"
                  onClick={() => setConfirm({ kick: member.user.id })}
                >
                  {member.user.display_name}님 내보내기
                </button>
              ),
            )}

        {confirm === 'leave' || confirm === 'close' ? (
          <span className="room-confirm">
            {confirm === 'close'
              ? '방을 닫으면 모두 나가게 되고 되돌릴 수 없어요.'
              : isHost && room.members.length > 1
                ? '나가면 가장 먼저 들어온 사람이 방장이 돼요.'
                : isHost
                  ? '혼자 있는 방이라 나가면 방이 사라져요.'
                  : '방에서 나갈까요?'}
            <button type="button" className="button-ghost is-danger" onClick={() => void leave()}>
              {confirm === 'close' ? '방 닫기' : '나가기'}
            </button>
            <button type="button" className="button-ghost" onClick={() => setConfirm(null)}>
              취소
            </button>
          </span>
        ) : (
          <>
            <button type="button" className="button-ghost" onClick={() => setConfirm('leave')}>
              <DoorOpen size={16} />
              방에서 나가기
            </button>
            {isHost && (
              <button type="button" className="button-ghost is-danger" onClick={() => setConfirm('close')}>
                방 닫기
              </button>
            )}
          </>
        )}
      </section>
    </section>
  )
}
