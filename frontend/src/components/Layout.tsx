import { CircleUserRound } from 'lucide-react'
import { NavLink, Outlet } from 'react-router-dom'

import { useAuth } from '../hooks/useAuth'

export default function Layout() {
  const { me, status } = useAuth()
  const user = me?.user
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
