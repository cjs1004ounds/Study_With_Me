import { Link } from 'react-router-dom'

export default function NotFoundPage() {
  return (
    <section className="page not-found">
      <img className="not-found-icon" src="/placeholder/icon.png" alt="" width={96} height={96} />
      <h1>찾는 페이지가 없어요</h1>
      <p className="muted">주소가 바뀌었거나 지워진 페이지예요.</p>
      <div className="not-found-actions">
        <Link to="/" className="button-secondary">
          내 램플링으로
        </Link>
        <Link to="/study" className="button-primary">
          바로 공부하기
        </Link>
      </div>
    </section>
  )
}
