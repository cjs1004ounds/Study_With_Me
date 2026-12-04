import { Link } from 'react-router-dom'

import { EFFECTIVE_DATE, OPERATOR, PRIVACY, TERMS, type LegalSection } from '../lib/legal'

interface Props {
  kind: 'privacy' | 'terms'
}

/** 개인정보처리방침과 이용약관 */
export default function LegalPage({ kind }: Props) {
  const privacy = kind === 'privacy'
  const sections: LegalSection[] = privacy ? PRIVACY : TERMS
  return (
    <article className="page legal-page">
      <header>
        <h1>{privacy ? '개인정보처리방침' : '이용약관'}</h1>
        <p className="muted">
          {OPERATOR.service}, 시행일 {EFFECTIVE_DATE}
        </p>
        <nav className="legal-switch" aria-label="약관">
          <Link to={privacy ? '/terms' : '/privacy'}>{privacy ? '이용약관 보기' : '개인정보처리방침 보기'}</Link>
        </nav>
      </header>
      <ol className="legal-sections">
        {sections.map((section) => (
          <li key={section.title}>
            <h2>{section.title}</h2>
            {section.body.map((part, index) =>
              Array.isArray(part) ? (
                <ul key={index}>
                  {part.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : (
                <p key={index}>{part}</p>
              ),
            )}
            {section.table && (
              // 휴대폰에서는 표를 옆으로 밀어 보므로 키보드로도 움직일 수 있게 한다.
              <div className="legal-table" tabIndex={0} role="region" aria-label={`${section.title} 표`}>
                <table>
                  <thead>
                    <tr>
                      {section.table.head.map((cell) => (
                        <th key={cell} scope="col">
                          {cell}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {section.table.rows.map((row) => (
                      <tr key={row[0]}>
                        {row.map((cell, index) => (
                          <td key={index}>{cell}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </li>
        ))}
      </ol>
    </article>
  )
}
