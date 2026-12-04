import { ImagePlus, X } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'

import { remainingCreations, useAuth } from '../hooks/useAuth'

import { api, type Theme } from '../lib/api'
import { THEME_OPTIONS } from '../lib/characterAssets'

const MAX_CHARACTER_IMAGES = 3
const MAX_MB = 10
const PERSONALITY_EXAMPLES = ['다정하고 차분함', '장난기 많고 밝음', '무뚝뚝하지만 챙겨 줌', '존댓말을 쓰는 선배']

export default function CreateCharacterPage() {
  const navigate = useNavigate()
  const { status, me, refresh } = useAuth()
  const [files, setFiles] = useState<File[]>([])
  const [name, setName] = useState('')
  const [personality, setPersonality] = useState('')
  const [theme, setTheme] = useState<Theme>('my-room')
  const [rights, setRights] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [dragging, setDragging] = useState(false)

  // 장면 방식이면 캐릭터가 이미 책상에 앉아 있는 가로 그림 한 장을 받아서 그대로 움직이는 영상으로 만든다.
  const scene = me?.usage?.source_kind === 'scene'
  // 캐릭터만 움직이는 방식: 어떤 그림을 올려도 책상에 앉은 모습으로 다시 그린다.
  const stage = me?.usage?.source_kind === 'stage'
  const MAX_IMAGES = scene ? 1 : MAX_CHARACTER_IMAGES
  const videosLeft = me?.usage?.videos_left ?? null
  const weeklyLimit = me?.usage?.weekly_video_limit ?? null
  const myVideosLeft = me?.usage?.my_videos_left ?? null

  const previews = useMemo(() => files.map((file) => URL.createObjectURL(file)), [files])
  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews])

  const addFiles = (incoming: FileList | null) => {
    if (!incoming) return
    const images = [...incoming].filter((file) => file.type.startsWith('image/'))
    const tooBig = images.find((file) => file.size > MAX_MB * 1024 * 1024)
    if (tooBig) {
      setError(`${tooBig.name} 파일이 ${MAX_MB}MB보다 커요.`)
      return
    }
    setError(null)
    setFiles((prev) => [...prev, ...images].slice(0, MAX_IMAGES))
  }

  const remaining = remainingCreations(me)
  const outOfVideos = videosLeft === 0 || myVideosLeft === 0
  const canSubmit =
    files.length > 0 && name.trim().length > 0 && rights && !submitting && remaining > 0 && !outOfVideos

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!canSubmit) return
    setSubmitting(true)
    setError(null)

    const form = new FormData()
    files.forEach((file) => form.append('images', file))
    form.append('name', name.trim())
    form.append('personality', personality.trim())
    form.append('theme', theme)
    form.append('rights_confirmed', 'true')

    try {
      const created = await api.createCharacter(form)
      await api.startGeneration(created.id)
      void refresh()
      navigate(`/characters/${created.id}`)
    } catch (caught) {
      setError((caught as Error).message)
      setSubmitting(false)
    }
  }

  if (status === 'loading') return null
  if (status === 'ready' && !me?.user) return <Navigate to="/login?next=/characters/new" replace />

  return (
    <section className="page create">
      <Link to="/" className="back-link">
        내 램플링으로 돌아가기
      </Link>
      <h1>새 램플링 만들기</h1>
      <p className="muted">
        {scene
          ? '캐릭터가 책상에 앉아 공부하는 그림을 올리면, 그 그림 그대로 움직이는 램플링으로 만들어 드려요.'
          : stage
            ? '좋아하는 캐릭터 그림을 올리면 작은 피규어 모습으로 다시 그려서, 공부방 책상에 앉아 같이 공부하는 램플링으로 만들어 드려요.'
            : '좋아하는 캐릭터 이미지를 올리면 생김새를 분석해서, 스탠드 아래에서 같이 공부하는 램플링으로 만들어 드려요.'}
      </p>

      {me?.usage && (
        <p className={`notice ${remaining === 0 ? 'is-error' : ''}`}>
          {remaining > 0
            ? `오늘 ${remaining}개 더 만들 수 있어요. 램플링마다 다시 만들기는 ${me.usage.regenerate_limit}번까지 할 수 있어요.`
            : `오늘은 램플링을 ${me.usage.daily_character_limit}개 다 만들었어요. 내일 다시 만들 수 있어요.`}
        </p>
      )}
      {videosLeft === 0 ? (
        <p className="notice is-error">이번 달에 만들 수 있는 영상을 모두 만들었어요. 다음 달에 다시 만들 수 있어요.</p>
      ) : myVideosLeft === 0 ? (
        <p className="notice is-error">
          영상은 7일 동안 {weeklyLimit}번까지 만들 수 있어요. 며칠 뒤에 다시 만들 수 있어요.
        </p>
      ) : myVideosLeft !== null ? (
        <p className="notice">7일 동안 영상을 {myVideosLeft}번 더 만들 수 있어요.</p>
      ) : (
        videosLeft !== null && <p className="notice">이번 달에 영상을 {videosLeft}번 더 만들 수 있어요.</p>
      )}

      <form className="create-form" onSubmit={submit}>
        <fieldset className="form-section">
          <legend>
            {scene ? '장면 그림' : '캐릭터 이미지'}{' '}
            <span className="muted">{scene ? '가로 그림 1장' : `최대 ${MAX_IMAGES}장`}</span>
          </legend>
          <div
            className={`dropzone ${dragging ? 'is-dragging' : ''}`}
            onDragOver={(event) => {
              event.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault()
              setDragging(false)
              addFiles(event.dataTransfer.files)
            }}
          >
            {previews.map((url, index) => (
              <figure key={url} className="dropzone-preview">
                <img src={url} alt={`업로드한 이미지 ${index + 1}`} />
                <button
                  type="button"
                  className="dropzone-remove"
                  onClick={() => setFiles((prev) => prev.filter((_, i) => i !== index))}
                  aria-label="이미지 빼기"
                >
                  <X size={14} />
                </button>
              </figure>
            ))}
            {files.length < MAX_IMAGES && (
              <label className="dropzone-add">
                <ImagePlus size={26} />
                <span>이미지 추가</span>
                <small>PNG, JPG, WEBP</small>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple={!scene}
                  onChange={(event) => {
                    addFiles(event.target.files)
                    event.target.value = ''
                  }}
                />
              </label>
            )}
          </div>
          <p className="field-hint">
            {scene
              ? '가로로 긴 그림(예: 1280x704)을 올려 주세요. 화면 가운데에 캐릭터가 있고 손과 공책이 보이면 움직임이 자연스러워요.'
              : stage
                ? '얼굴과 옷이 잘 보이는 그림일수록 닮게 나와요. 초록 배경과 분홍 책상으로 직접 만든 그림을 올리면 그 그림을 그대로 써요.'
                : '정면이 잘 보이는 전신 이미지일수록 결과가 좋아요. 배경이 단순하면 더 좋아요.'}
          </p>
        </fieldset>

        <fieldset className="form-section">
          <legend>이름</legend>
          <input
            className="text-input"
            value={name}
            maxLength={40}
            onChange={(event) => setName(event.target.value)}
            placeholder="예: 귤이"
            required
          />
        </fieldset>

        <fieldset className="form-section">
          <legend>
            성격과 말투 <span className="muted">선택</span>
          </legend>
          <textarea
            className="text-input"
            rows={3}
            maxLength={500}
            value={personality}
            onChange={(event) => setPersonality(event.target.value)}
            placeholder="램플링이 어떤 말투로 응원해 주면 좋을지 적어 주세요."
          />
          <p className="field-hint">
            존댓말이나 반말, 분위기, 말버릇을 적으면 대사에 반영돼요. 대사는 다음 단계에서 고칠 수 있어요.
          </p>
          <div className="chip-row">
            {PERSONALITY_EXAMPLES.map((example) => (
              <button
                key={example}
                type="button"
                className="chip"
                onClick={() => setPersonality((prev) => (prev ? `${prev}, ${example}` : example))}
              >
                {example}
              </button>
            ))}
          </div>
        </fieldset>

        {/* 장면 방식은 올린 그림의 배경을 그대로 쓰므로 장소를 고르지 않는다. */}
        {!scene && !stage && (
          <fieldset className="form-section">
            <legend>공부할 장소</legend>
            <div className="theme-grid" role="radiogroup">
              {THEME_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={theme === option.id}
                  className={`theme-option ${theme === option.id ? 'is-active' : ''}`}
                  onClick={() => setTheme(option.id)}
                >
                  <span className="theme-swatch" aria-hidden="true">
                    {option.colors.map((color) => (
                      <span key={color} style={{ background: color }} />
                    ))}
                  </span>
                  <strong>{option.label}</strong>
                  <span>{option.hint}</span>
                </button>
              ))}
            </div>
          </fieldset>
        )}

        <fieldset className="form-section rights">
          <label className="toggle-field">
            <input type="checkbox" checked={rights} onChange={(event) => setRights(event.target.checked)} />
            <span>직접 만들었거나 사용할 권리가 있는 이미지예요.</span>
          </label>
          <p className="field-hint">
            다른 작품의 캐릭터나 실존 인물 사진은 올리지 말아 주세요. 만든 결과물은 나만 볼 수 있어요.
          </p>
        </fieldset>

        {error && <p className="notice is-error">{error}</p>}

        <div className="form-actions">
          <button type="submit" className="button-primary" disabled={!canSubmit}>
            {submitting ? '업로드하는 중' : '램플링 만들기 시작'}
          </button>
        </div>
      </form>
    </section>
  )
}
