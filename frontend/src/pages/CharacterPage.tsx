import { Check, Loader2, MessageCircle, RefreshCw, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import FigurePicker from '../components/character/FigurePicker'
import LoopPreview from '../components/character/LoopPreview'
import ProfileEditor from '../components/character/ProfileEditor'
import StepIndicator from '../components/character/StepIndicator'
import { useAuth } from '../hooks/useAuth'
import { api, type CharacterDetail, type CharacterProfile } from '../lib/api'
import { BUSY_STATUSES } from '../lib/characterAssets'
import { creationCopy } from '../lib/creationCopy'

const POLL_MS = 2000

export default function CharacterPage() {
  const { characterId = '' } = useParams()
  const navigate = useNavigate()
  const { status: authStatus, me, refresh } = useAuth()
  const copy = creationCopy(me?.usage?.source_kind)
  const [character, setCharacter] = useState<CharacterDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [repicking, setRepicking] = useState(false)
  const [editingLines, setEditingLines] = useState(false)

  const load = useCallback(async () => {
    try {
      setCharacter(await api.getCharacter(characterId))
      setError(null)
    } catch (caught) {
      setError((caught as Error).message)
    }
  }, [characterId])

  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0)
    return () => window.clearTimeout(first)
  }, [load])

  const busy = character ? BUSY_STATUSES.includes(character.status) : false

  useEffect(() => {
    if (!busy) return
    const timer = window.setInterval(() => void load(), POLL_MS)
    return () => window.clearInterval(timer)
  }, [busy, load])

  const run = async (action: () => Promise<CharacterDetail>) => {
    setPending(true)
    setError(null)
    try {
      setCharacter(await action())
      setRepicking(false)
      setEditingLines(false)
      // 영상을 만들면 이번 달 남은 횟수가 바뀐다.
      void refresh()
    } catch (caught) {
      setError((caught as Error).message)
    } finally {
      setPending(false)
    }
  }

  const saveAndConfirm = (profile: CharacterProfile) =>
    run(async () => {
      await api.updateProfile(characterId, profile)
      return api.confirmProfile(characterId)
    })

  const remove = async () => {
    if (!window.confirm('이 램플링을 삭제할까요? 만든 이미지와 영상도 함께 지워져요.')) return
    try {
      await api.deleteCharacter(characterId)
      navigate('/')
    } catch (caught) {
      setError((caught as Error).message)
    }
  }

  // 만들기 방식을 알기 전에 그리면 문구가 한 번 바뀌어 보이므로 로그인 정보까지 기다린다.
  if (!character || authStatus === 'loading') {
    return (
      <section className="page">
        {error ? <p className="notice is-error">{error}</p> : <p className="muted">불러오는 중이에요.</p>}
        <Link to="/" className="back-link">
          내 램플링으로 돌아가기
        </Link>
      </section>
    )
  }

  const busyMessage = copy.busy[character.status]
  const figures = character.assets.filter((asset) => asset.type === 'figure')

  return (
    <section className="page character-page">
      <Link to="/" className="back-link">
        내 램플링으로 돌아가기
      </Link>

      <header className="character-header">
        <div>
          <h1>{character.name}</h1>
          <p className="muted">{copy.status[character.status]}</p>
        </div>
        <button type="button" className="button-ghost" onClick={() => void remove()}>
          <Trash2 size={16} />
          삭제
        </button>
      </header>

      <StepIndicator status={character.status} jobs={character.jobs} copy={copy} />

      {error && <p className="notice is-error">{error}</p>}

      {busyMessage && (
        <div className="busy-card">
          <Loader2 className="spin" size={28} />
          <div>
            <strong>{busyMessage.title}</strong>
            <p className="muted">{busyMessage.body}</p>
            <p className="muted small">이 페이지를 닫아도 계속 진행돼요.</p>
          </div>
        </div>
      )}

      {character.status === 'review_profile' && character.profile && (
        <ProfileEditor
          name={character.name}
          profile={character.profile}
          pending={pending}
          confirmLabel={copy.profile.confirm}
          onConfirm={(profile) => void saveAndConfirm(profile)}
          onSuggestLines={(style) => api.suggestLines(characterId, style)}
          onReanalyze={() => void run(() => api.regenerate(characterId, 'analyze'))}
        />
      )}

      {(character.status === 'pick_figure' || repicking) && (
        <FigurePicker
          figures={figures}
          copy={copy.picture}
          pending={pending}
          onChoose={(assetId) => void run(() => api.chooseFigure(characterId, assetId))}
          onRegenerate={() => void run(() => api.regenerate(characterId, 'figure'))}
          onCancel={repicking ? () => setRepicking(false) : undefined}
        />
      )}

      {character.status === 'ready' && editingLines && character.profile && (
        <ProfileEditor
          mode="edit"
          name={character.name}
          profile={character.profile}
          pending={pending}
          confirmLabel="저장하기"
          onConfirm={(profile) => void run(() => api.updateProfile(characterId, profile))}
          onSuggestLines={(style) => api.suggestLines(characterId, style)}
          onCancel={() => setEditingLines(false)}
        />
      )}

      {(character.status === 'review_loops' || character.status === 'ready') && !repicking && !editingLines && (
        <LoopPreview
          character={character}
          copy={copy.loops}
          pending={pending}
          onApprove={() => void run(() => api.approve(characterId))}
          onRegenerateLoops={() => void run(() => api.regenerate(characterId, 'loops'))}
          onRepick={() => setRepicking(true)}
        />
      )}

      {character.status === 'failed' && (
        <div className="busy-card is-error">
          <div>
            <strong>만드는 도중에 문제가 생겼어요</strong>
            <p className="muted">{character.error ?? '잠시 후 다시 시도해 주세요.'}</p>
          </div>
          <button type="button" className="button-primary" disabled={pending} onClick={() => void run(() => api.retry(characterId))}>
            <RefreshCw size={16} />
            다시 시도
          </button>
        </div>
      )}

      {character.status === 'ready' && !editingLines && (
        <div className="ready-card">
          <Check size={22} />
          <span>{character.name}의 공부방이 준비됐어요.</span>
          <button type="button" className="button-secondary" onClick={() => setEditingLines(true)}>
            <MessageCircle size={16} />
            말투와 대사 고치기
          </button>
          <Link to={`/study/${character.id}`} className="button-primary">
            같이 공부하기
          </Link>
        </div>
      )}
    </section>
  )
}
