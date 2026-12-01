import { Link } from 'react-router-dom'

import { DEMO_CHARACTER } from '../lib/characters'
import { josa } from '../lib/korean'

export default function HomePage() {
  return (
    <section className="page">
      <h1>내 캐릭터</h1>
      <Link to="/study" className="demo-card">
        <img src={DEMO_CHARACTER.poster} alt="" />
        <div>
          <strong>{josa(DEMO_CHARACTER.name, '과', '와')} 공부하기</strong>
          <span className="muted">기본 캐릭터로 바로 시작해 보세요.</span>
        </div>
      </Link>
    </section>
  )
}
