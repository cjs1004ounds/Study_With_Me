import { CircleUserRound } from 'lucide-react'
import { NavLink, Outlet } from 'react-router-dom'

import { useAuth } from '../hooks/useAuth'

function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="#6b9e78" />
      <path d="M14 20c6-3 12-3 18 1v26c-6-4-12-4-18-1z" fill="#fdf8f1" />
      <path d="M50 20c-6-3-12-3-18 1v26c6-4 12-4 18-1z" fill="#f1e6d6" />
    </svg>
  )
}

export default function Layout() {
  const { me, status } = useAuth()
  const user = me?.user
  return (
    <div className="layout">
      <header className="layout-header">
        <NavLink to="/" className="brand" aria-label="Study With Me 처음으로">
          <BrandMark />
          <span className="brand-name">Study With Me</span>
        </NavLink>
        <nav className="layout-nav" aria-label="주요 메뉴">
          <NavLink to="/" end>
            내 캐릭터
          </NavLink>
          <NavLink to="/characters/new">새 캐릭터</NavLink>
          <NavLink to="/stats">공부 기록</NavLink>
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
    </div>
  )
}
