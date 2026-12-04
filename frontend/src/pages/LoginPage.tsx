import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'

import { useAuth } from '../hooks/useAuth'
import { api, ApiError } from '../lib/api'

const ERROR_TEXT: Record<string, string> = {
  cancelled: '로그인을 취소했어요.',
  state: '로그인 요청이 만료됐어요. 다시 시도해 주세요.',
  provider: '지금은 쓸 수 없는 로그인 방식이에요.',
  provider_error: '카카오나 네이버와 연결하지 못했어요. 잠시 후 다시 시도해 주세요.',
}

function safeNext(value: string | null): string {
  return value && value.startsWith('/') && !value.startsWith('//') ? value : '/'
}

export default function LoginPage() {
  const { status, me, login, signup } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [code, setCode] = useState('')
  // 인증 코드를 보낸 주소와, 다시 보낼 수 있을 때까지 남은 초
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null)
  const [wait, setWait] = useState(0)
  const [sending, setSending] = useState(false)
  const [agree, setAgree] = useState(false)
  const [error, setError] = useState<string | null>(() => ERROR_TEXT[params.get('error') ?? ''] ?? null)

  useEffect(() => {
    if (wait <= 0) return
    const timer = window.setTimeout(() => setWait((left) => left - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [wait])

  if (me?.user) return <Navigate to={next} replace />

  const emailSignup = me?.email_signup ?? 'code'
  const needsCode = mode === 'signup' && emailSignup === 'code'
  const codeReady = codeSentTo === email.trim().toLowerCase()

  const sendCode = async () => {
    setSending(true)
    setError(null)
    try {
      await api.signupCode(email.trim())
      setCodeSentTo(email.trim().toLowerCase())
      setWait(60)
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : '인증 코드를 보내지 못했어요.')
    } finally {
      setSending(false)
    }
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      if (mode === 'login') await login(email, password)
      else await signup(email, password, name, needsCode ? code : undefined, agree)
      navigate(next, { replace: true })
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : '로그인하지 못했어요.')
    } finally {
      setBusy(false)
    }
  }

  const providers = me?.providers ?? []

  return (
    <section className="page auth-page">
      <div className="auth-card">
        <header>
          <img className="auth-icon" src="/placeholder/icon.png" alt="" width={64} height={64} />
          <h1>{mode === 'login' ? '로그인' : '가입하기'}</h1>
          <p className="muted">로그인하면 내 램플링을 만들 수 있고, 공부 기록이 다른 기기에서도 이어져요.</p>
        </header>

        {status === 'offline' && <p className="notice is-error">서버에 연결되지 않아 지금은 로그인할 수 없어요.</p>}
        {error && (
          <p className="notice is-error" role="alert">
            {error}
          </p>
        )}

        {providers.length > 0 && (
          <div className="auth-social">
            {providers.map((provider) => (
              <a
                key={provider.id}
                className={`social-button is-${provider.id}`}
                href={api.oauthStartUrl(provider.id, next)}
              >
                <span className="social-mark" aria-hidden="true">
                  {provider.id === 'kakao' ? <KakaoMark /> : <NaverMark />}
                </span>
                {provider.label}로 시작하기
              </a>
            ))}
            <p className="auth-legal">
              처음 시작하면 만 14세 이상이며 <Link to="/terms">이용약관</Link>과{' '}
              <Link to="/privacy">개인정보처리방침</Link>에 동의하는 것으로 봐요.
            </p>
            <p className="auth-divider">
              <span>또는 이메일로</span>
            </p>
          </div>
        )}

        <form className="auth-form" onSubmit={submit}>
          <label>
            <span>이메일</span>
            <input
              className="text-input"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          {needsCode && (
            <div className="auth-code">
              <label>
                <span>인증 코드</span>
                <input
                  className="text-input"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
                  placeholder={codeReady ? '메일로 받은 6자리' : '먼저 코드를 받아 주세요'}
                  disabled={!codeReady}
                />
              </label>
              <button
                type="button"
                className="button-secondary"
                disabled={sending || wait > 0 || !/^\S+@\S+\.\S+$/.test(email.trim())}
                onClick={() => void sendCode()}
              >
                {wait > 0 ? `다시 받기 ${wait}초` : codeReady ? '다시 받기' : '코드 받기'}
              </button>
              {codeReady && (
                <em className="field-hint">
                  {codeSentTo}로 코드를 보냈어요. 10분 안에 넣어 주세요. 메일이 안 보이면 스팸함도 봐 주세요.
                </em>
              )}
            </div>
          )}
          <label>
            <span>비밀번호</span>
            <input
              className="text-input"
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              minLength={mode === 'signup' ? 8 : undefined}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            {mode === 'signup' && <em className="field-hint">8자 이상</em>}
          </label>
          {mode === 'signup' && (
            <label>
              <span>부를 이름</span>
              <input
                className="text-input"
                maxLength={40}
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="램플링이 이 이름으로 불러 줘요"
              />
            </label>
          )}
          {mode === 'signup' && (
            <label className="auth-agree">
              <input type="checkbox" checked={agree} onChange={(event) => setAgree(event.target.checked)} required />
              <span>
                만 14세 이상이고,{' '}
                <Link to="/terms" target="_blank">
                  이용약관
                </Link>
                과{' '}
                <Link to="/privacy" target="_blank">
                  개인정보처리방침
                </Link>
                에 동의해요
              </span>
            </label>
          )}
          <button
            type="submit"
            className="button-primary"
            disabled={
              busy ||
              status !== 'ready' ||
              (needsCode && (!codeReady || code.length !== 6)) ||
              (mode === 'signup' && !agree)
            }
          >
            {busy ? '잠시만요' : mode === 'login' ? '로그인' : '가입하기'}
          </button>
        </form>

        {emailSignup === 'off' && mode === 'login' ? (
          <p className="auth-switch muted">
            이메일 가입은 지금 받지 않아요. 처음이라면 카카오나 네이버로 시작해 주세요.
          </p>
        ) : (
          <p className="auth-switch">
            {mode === 'login' ? '처음이라면' : '이미 가입했다면'}{' '}
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setMode(mode === 'login' ? 'signup' : 'login')
                setError(null)
              }}
            >
              {mode === 'login' ? '이메일로 가입하기' : '로그인하기'}
            </button>
          </p>
        )}
      </div>
    </section>
  )
}

function KakaoMark() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18">
      <path
        fill="currentColor"
        d="M12 3.5c-5.25 0-9.5 3.33-9.5 7.44 0 2.62 1.73 4.92 4.35 6.25l-.9 3.33c-.08.3.26.54.52.37l3.97-2.62c.5.06 1.02.1 1.56.1 5.25 0 9.5-3.33 9.5-7.43S17.25 3.5 12 3.5z"
      />
    </svg>
  )
}

function NaverMark() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16">
      <path fill="currentColor" d="M15.56 12.72 8.2 2H2v20h6.44V11.28L15.8 22H22V2h-6.44z" />
    </svg>
  )
}
