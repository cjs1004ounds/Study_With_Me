import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'

import { remainingCreations, useAuth } from '../hooks/useAuth'
import { ApiError } from '../lib/api'

const PROVIDER_LABEL: Record<string, string> = { kakao: '카카오', naver: '네이버' }

export default function AccountPage() {
  const { status, me, logout, deleteAccount } = useAuth()
  const navigate = useNavigate()
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (status === 'loading') return null
  if (!me?.user) return <Navigate to="/login?next=/account" replace />

  const { user, usage } = me
  const method = user.providers.length
    ? user.providers.map((provider) => PROVIDER_LABEL[provider] ?? provider).join(', ')
    : '이메일'

  const remove = async () => {
    try {
      await deleteAccount()
      navigate('/', { replace: true })
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : '탈퇴하지 못했어요.')
    }
  }

  return (
    <section className="page account-page">
      <h1>내 계정</h1>

      <dl className="account-info">
        <div>
          <dt>이름</dt>
          <dd>{user.display_name}</dd>
        </div>
        <div>
          <dt>로그인 방식</dt>
          <dd>
            {method}
            {user.email && <span className="muted"> ({user.email})</span>}
          </dd>
        </div>
        {usage && (
          <div>
            <dt>오늘 만든 램플링</dt>
            <dd>
              {usage.created_today}개 / {usage.daily_character_limit}개
              <span className="muted"> (오늘 {remainingCreations(me)}개 더 만들 수 있어요)</span>
            </dd>
          </div>
        )}
      </dl>

      <div className="account-actions">
        <button type="button" className="button-secondary" onClick={() => void logout().then(() => navigate('/'))}>
          로그아웃
        </button>
      </div>

      <section className="account-danger">
        <h2>탈퇴하기</h2>
        <p className="muted">계정과 만든 램플링, 올린 이미지, 공부 기록이 모두 지워지고 되돌릴 수 없어요.</p>
        {error && <p className="notice is-error">{error}</p>}
        {confirming ? (
          <div className="account-actions">
            <button type="button" className="button-danger" onClick={() => void remove()}>
              모두 지우고 탈퇴하기
            </button>
            <button type="button" className="button-secondary" onClick={() => setConfirming(false)}>
              취소
            </button>
          </div>
        ) : (
          <button type="button" className="link-button is-danger" onClick={() => setConfirming(true)}>
            탈퇴하기
          </button>
        )}
      </section>
    </section>
  )
}
