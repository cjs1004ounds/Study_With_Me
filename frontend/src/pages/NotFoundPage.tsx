import { Link } from 'react-router-dom'

export default function NotFoundPage() {
  return (
    <section className="page">
      <h1>페이지를 찾을 수 없습니다</h1>
      <p>
        <Link to="/">처음으로 돌아가기</Link>
      </p>
    </section>
  )
}
