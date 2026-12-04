import { CircleUserRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'

import { useAuth } from '../hooks/useAuth'
import { api } from '../lib/api'
import { OPERATOR } from '../lib/legal'

export default function Layout() {
  const { me, status } = useAuth()
  const user = me?.user
  const location = useLocation()
  // 새로 받은 불빛과 친구 신청 수. 화면을 옮길 때마다 다시 확인한다.
  const [news, setNews] = useState(0)

  useEffect(() => {
    if (!user) return
    let cancelled = false
    const check = () => {
      if (document.visibilityState !== 'visible') return
      api
        .socialMe()
        .then((social) => {
          if (!cancelled) setNews(social.unread_cheers + social.incoming_requests)
        })
        .catch(() => undefined)
    }
    check()
    // 다른 앱이나 탭에 갔다가 돌아왔을 때도 확인한다.
    window.addEventListener('focus', check)
    return () => {
      cancelled = true
      window.removeEventListener('focus', check)
    }
  }, [user, location.pathname])
  return (
    <div className="layout">
      <header className="layout-header">
        <NavLink to="/" className="brand" aria-label="Lampling 처음으로">
          <img className="brand-mark" src="/favicon.svg" alt="" width={28} height={28} />
          <span className="brand-name">Lampling</span>
        </NavLink>
        <nav className="layout-nav" aria-label="주요 메뉴">
          <NavLink to="/" end>
            내 램플링
          </NavLink>
          <NavLink to="/characters/new">새 램플링</NavLink>
          <NavLink to="/stats">공부 기록</NavLink>
          {user && (
            <NavLink
              to="/friends"
              className={({ isActive }) =>
                `nav-friends ${isActive || location.pathname.startsWith('/rooms') ? 'active' : ''}`
              }
            >
              친구
              {news > 0 && location.pathname !== '/friends' && (
                <span className="nav-badge" aria-label={`새 소식 ${news}개`}>
                  {news > 9 ? '9+' : news}
                </span>
              )}
            </NavLink>
          )}
          {status !== 'offline' &&
            (user ? (
              <NavLink to="/account" className="nav-account" aria-label="내 계정">
                <CircleUserRound size={18} aria-hidden="true" />
                <span className="nav-account-name">{user.display_name}</span>
              </NavLink>
            ) : (
              <NavLink to="/login" className="nav-login">
                로그인
              </NavLink>
            ))}
        </nav>
      </header>
      <main className="layout-main">
        <Outlet />
      </main>
      <footer className="layout-footer">
        <Link to="/terms">이용약관</Link>
        <Link to="/privacy" className="is-strong">
          개인정보처리방침
        </Link>
        <a href={`mailto:${OPERATOR.email}`}>문의</a>
      </footer>
    </div>
  )
}
