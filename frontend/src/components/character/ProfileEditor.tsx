import { useState } from 'react'

import type { CharacterProfile, LineSuggestion, ProfileLines } from '../../lib/api'

type LineKey = 'start' | 'rest' | 'resume' | 'finish' | 'task_done'

interface Props {
  name: string
  profile: CharacterProfile
  pending: boolean
  /** review: 만드는 도중에 분석 결과를 확인한다. edit: 완성한 램플링의 말투와 대사만 고친다. */
  mode?: 'review' | 'edit'
  confirmLabel: string
  onConfirm: (profile: CharacterProfile) => void
  /** 적어 둔 말투에 맞는 대사를 받아 온다. */
  onSuggestLines: (speechStyle: string) => Promise<LineSuggestion>
  onReanalyze?: () => void
  onCancel?: () => void
}

const LINE_FIELDS: { key: LineKey; label: string; hint: string }[] = [
  { key: 'start', label: '공부를 시작할 때', hint: '오늘도 같이 해 보자.' },
  { key: 'rest', label: '쉬는 시간이 될 때', hint: '여기까지 잘했어. 잠깐 쉬자.' },
  { key: 'resume', label: '다시 집중할 때', hint: '좋아, 이어서 가 보자.' },
  { key: 'finish', label: '오늘 공부를 마칠 때', hint: '오늘 정말 수고했어.' },
  { key: 'task_done', label: '할 일을 끝냈을 때', hint: '하나 끝냈다! 잘했어.' },
]

const toText = (items: string[] | undefined) => (items ?? []).join('\n')
const toList = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 8)

const linesToText = (lines: ProfileLines): Record<LineKey, string> => ({
  start: toText(lines.start),
  rest: toText(lines.rest),
  resume: toText(lines.resume),
  finish: toText(lines.finish),
  task_done: toText(lines.task_done),
})

export default function ProfileEditor({
  name,
  profile,
  pending,
  mode = 'review',
  confirmLabel,
  onConfirm,
  onSuggestLines,
  onReanalyze,
  onCancel,
}: Props) {
  const [summary, setSummary] = useState(profile.summary)
  const [keywords, setKeywords] = useState(profile.personality_keywords.join(', '))
  const [speechStyle, setSpeechStyle] = useState(profile.speech_style)
  const [palette, setPalette] = useState(profile.palette)
  const [lines, setLines] = useState(() => linesToText(profile.lines))
  const [rewriting, setRewriting] = useState(false)
  const [rewriteError, setRewriteError] = useState<string | null>(null)

  const editing = mode === 'edit'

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
        task_done: toList(lines.task_done),
      },
    })
  }

  const rewriteLines = async () => {
    setRewriting(true)
    setRewriteError(null)
    try {
      const suggestion = await onSuggestLines(speechStyle.trim())
      // 서버가 어떻게 읽었는지 보이도록 말투 칸도 읽어 낸 이름으로 바꾼다.
      setSpeechStyle(suggestion.speech_style)
      setLines(linesToText(suggestion.lines))
    } catch (caught) {
      setRewriteError((caught as Error).message)
    } finally {
      setRewriting(false)
    }
  }

  const speechField = (
    <div className="field speech-field">
      <label className="field">
        <span>말투</span>
        <input
          className="text-input"
          value={speechStyle}
          maxLength={40}
          placeholder="예: 다정한 존댓말, 무뚝뚝하지만 챙겨 주는 선배"
          onChange={(e) => setSpeechStyle(e.target.value)}
        />
      </label>
      <div className="speech-actions">
        <button type="button" className="button-secondary" disabled={pending || rewriting} onClick={() => void rewriteLines()}>
          {rewriting ? '바꾸는 중' : '이 말투로 대사 바꾸기'}
        </button>
        <span className="field-hint">
          적어 둔 말투에 맞춰 아래 대사를 모두 바꿔요. 직접 고친 대사도 새로 바뀌어요.
        </span>
      </div>
      {rewriteError && <p className="notice is-error">{rewriteError}</p>}
    </div>
  )

  return (
    <div className="panel-card">
      <header className="panel-card-header">
        <h2>{editing ? `${name}의 말투와 대사` : `${name}의 프로필을 확인해 주세요`}</h2>
        <p className="muted">
          {editing
            ? '대사는 공부 화면의 대화창에 나와요. 영상은 그대로 두고 말만 바꿔요.'
            : '분석 결과가 마음에 들지 않으면 직접 고쳐도 돼요. 대사는 공부 화면의 대화창에 나와요.'}
        </p>
      </header>

      {editing ? (
        speechField
      ) : (
        <div className="profile-grid">
          <label className="field">
            <span>소개</span>
            <textarea className="text-input" rows={2} value={summary} maxLength={300} onChange={(e) => setSummary(e.target.value)} />
          </label>

          <label className="field">
            <span>성격 키워드</span>
            <input className="text-input" value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="쉼표로 구분" />
          </label>

          {speechField}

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
      )}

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
        {onCancel && (
          <button type="button" className="button-ghost" disabled={pending} onClick={onCancel}>
            취소
          </button>
        )}
        {onReanalyze && (
          <button type="button" className="button-secondary" disabled={pending} onClick={onReanalyze}>
            다시 분석하기
          </button>
        )}
        <button type="button" className="button-primary" disabled={pending} onClick={confirm}>
          {confirmLabel}
        </button>
      </div>
    </div>
  )
}
