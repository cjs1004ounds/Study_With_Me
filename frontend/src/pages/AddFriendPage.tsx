import { UserPlus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'

import Avatar from '../components/social/Avatar'
import { useAuth } from '../hooks/useAuth'
import { api, ApiError, type PublicUser } from '../lib/api'
import { normalizeCodeInput } from '../lib/social'

/** 친구가 보낸 초대 링크로 들어오는 화면 */
export default function AddFriendPage() {
  const { code = '' } = useParams()
  const { status, me } = useAuth()
  const navigate = useNavigate()
  const [target, setTarget] = useState<PublicUser | null>(null)
  const [mine, setMine] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const value = normalizeCodeInput(code)
  const user = me?.user

  useEffect(() => {
    if (!user || !value) return
    let cancelled = false
    Promise.all([api.lookupFriendCode(value), api.socialMe()])
      .then(([found, social]) => {
        if (cancelled) return
        setTarget(found)
        setMine(social.id === found.id)
      })
      .catch((caught: Error) => {
        if (!cancelled) setError(caught instanceof ApiError ? caught.message : '친구 코드를 찾지 못했어요.')
      })
    return () => {
      cancelled = true
    }
  }, [user, value])

  if (status === 'loading') return null
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(`/friends/add/${value}`)}`} replace />

  const send = async () => {
    setSending(true)
    setError(null)
    try {
      const result = await api.sendFriendRequest(value)
      navigate('/friends', {
        replace: true,
        state: { notice: result.status === 'accepted' ? '이제 친구예요!' : '친구 신청을 보냈어요.' },
      })
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : '친구 신청을 보내지 못했어요.')
      setSending(false)
    }
  }

  return (
    <section className="page add-friend-page">
      <div className="panel-card add-friend-card">
        {target ? (
          <>
            <Avatar user={target} size={96} />
            <h1>{target.display_name}</h1>
            {mine ? (
              <p className="muted">내 초대 링크예요. 친구에게 보내 주세요.</p>
            ) : (
              <>
                <p className="muted">친구가 되면 서로 공부 중인지 보고 불빛을 보낼 수 있어요.</p>
                <button type="button" className="button-primary" disabled={sending} onClick={() => void send()}>
                  <UserPlus size={18} />
                  친구 신청 보내기
                </button>
              </>
            )}
          </>
        ) : (
          !error && <p className="muted">친구를 찾는 중이에요.</p>
        )}
        {error && <p className="notice is-error">{error}</p>}
        <Link to="/friends" className="back-link">
          친구 화면으로
        </Link>
      </div>
    </section>
  )
}
