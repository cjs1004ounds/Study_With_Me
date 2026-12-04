import { NavLink } from 'react-router-dom'

/** 친구 화면과 공부방 화면을 오가는 탭 */
export default function SocialTabs() {
  return (
    <nav className="social-tabs" aria-label="친구 메뉴">
      <NavLink to="/friends" end>
        친구
      </NavLink>
      <NavLink to="/rooms">공부방</NavLink>
    </nav>
  )
}
