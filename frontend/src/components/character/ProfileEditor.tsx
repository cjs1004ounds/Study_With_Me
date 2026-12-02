import { useState } from 'react'

import type { CharacterProfile, ProfileLines } from '../../lib/api'

interface Props {
  name: string
  profile: CharacterProfile
  pending: boolean
  confirmLabel: string
  onConfirm: (profile: CharacterProfile) => void
  onReanalyze: () => void
}

const LINE_FIELDS: { key: keyof ProfileLines; label: string; hint: string }[] = [
  { key: 'start', label: '공부를 시작할 때', hint: '오늘도 같이 해 보자.' },
  { key: 'rest', label: '쉬는 시간이 될 때', hint: '여기까지 잘했어. 잠깐 쉬자.' },
  { key: 'resume', label: '다시 집중할 때', hint: '좋아, 이어서 가 보자.' },
  { key: 'finish', label: '오늘 공부를 마칠 때', hint: '오늘 정말 수고했어.' },
]

const toText = (items: string[]) => items.join('\n')
const toList = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 8)

export default function ProfileEditor({ name, profile, pending, confirmLabel, onConfirm, onReanalyze }: Props) {
  const [summary, setSummary] = useState(profile.summary)
  const [keywords, setKeywords] = useState(profile.personality_keywords.join(', '))
  const [speechStyle, setSpeechStyle] = useState(profile.speech_style)
  const [palette, setPalette] = useState(profile.palette)
  const [lines, setLines] = useState<Record<keyof ProfileLines, string>>({
    start: toText(profile.lines.start),
    rest: toText(profile.lines.rest),
    resume: toText(profile.lines.resume),
    finish: toText(profile.lines.finish),
  })

  const confirm = () => {
    onConfirm({
      ...profile,
      summary: summary.trim(),
      personality_keywords: keywords
        .split(',')
        .map((word) => word.trim())
        .filter(Boolean)
        .slice(0, 6),
      speech_style: speechStyle.trim(),
      palette,
      lines: {
        start: toList(lines.start),
        rest: toList(lines.rest),
        resume: toList(lines.resume),
        finish: toList(lines.finish),
      },
    })
  }

  return (
    <div className="panel-card">
      <header className="panel-card-header">
        <h2>{name}의 프로필을 확인해 주세요</h2>
        <p className="muted">분석 결과가 마음에 들지 않으면 직접 고쳐도 돼요. 대사는 공부 화면 말풍선에 나와요.</p>
      </header>

      <div className="profile-grid">
        <label className="field">
          <span>소개</span>
          <textarea className="text-input" rows={2} value={summary} maxLength={300} onChange={(e) => setSummary(e.target.value)} />
        </label>

        <label className="field">
          <span>성격 키워드</span>
          <input className="text-input" value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="쉼표로 구분" />
        </label>

        <label className="field">
          <span>말투</span>
          <input className="text-input" value={speechStyle} maxLength={40} onChange={(e) => setSpeechStyle(e.target.value)} />
        </label>

        <div className="field">
          <span>대표 색상</span>
          <div className="palette-row">
            {(['primary', 'secondary', 'accent'] as const).map((key) => (
              <label key={key} className="color-field">
                <input
                  type="color"
                  value={palette[key]}
                  onChange={(e) => setPalette((prev) => ({ ...prev, [key]: e.target.value }))}
                  aria-label={{ primary: '주요 색', secondary: '보조 색', accent: '포인트 색' }[key]}
                />
                <small>{{ primary: '주요', secondary: '보조', accent: '포인트' }[key]}</small>
              </label>
            ))}
          </div>
        </div>
      </div>

      <h3 className="panel-subtitle">상황별 대사</h3>
      <p className="muted small">한 줄에 하나씩 적어 주세요. 그중 하나가 무작위로 나와요.</p>
      <div className="lines-grid">
        {LINE_FIELDS.map((field) => (
          <label key={field.key} className="field">
            <span>{field.label}</span>
            <textarea
              className="text-input"
              rows={3}
              value={lines[field.key]}
              placeholder={field.hint}
              onChange={(e) => setLines((prev) => ({ ...prev, [field.key]: e.target.value }))}
            />
          </label>
        ))}
      </div>

      <div className="form-actions">
        <button type="button" className="button-secondary" disabled={pending} onClick={onReanalyze}>
          다시 분석하기
        </button>
        <button type="button" className="button-primary" disabled={pending} onClick={confirm}>
          {confirmLabel}
        </button>
      </div>
    </div>
  )
}
