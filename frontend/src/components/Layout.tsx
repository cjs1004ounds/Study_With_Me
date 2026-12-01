import { NavLink, Outlet } from 'react-router-dom'

export default function Layout() {
  return (
    <div className="layout">
      <header className="layout-header">
        <NavLink to="/" className="brand">
          Study With Me
        </NavLink>
        <nav className="layout-nav">
          <NavLink to="/" end>
            내 캐릭터
          </NavLink>
          <NavLink to="/characters/new">새 캐릭터</NavLink>
          <NavLink to="/stats">공부 기록</NavLink>
        </nav>
      </header>
      <main className="layout-main">
        <Outlet />
      </main>
    </div>
  )
}
