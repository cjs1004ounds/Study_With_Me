import { Check, Loader2, RefreshCw, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import FigurePicker from '../components/character/FigurePicker'
import LoopPreview from '../components/character/LoopPreview'
import ProfileEditor from '../components/character/ProfileEditor'
import StepIndicator from '../components/character/StepIndicator'
import { api, type CharacterDetail, type CharacterProfile } from '../lib/api'
import { BUSY_STATUSES, STATUS_LABEL } from '../lib/characterAssets'

const POLL_MS = 2000

const BUSY_MESSAGE: Partial<Record<CharacterDetail['status'], { title: string; body: string }>> = {
  analyzing: { title: '캐릭터를 살펴보고 있어요', body: '생김새와 색, 어울리는 말투를 정리하는 중이에요.' },
  generating_figure: {
    title: '피규어 후보를 만들고 있어요',
    body: '책상 앞에 앉은 모습으로 몇 가지 후보를 그리는 중이에요. 몇 분 정도 걸릴 수 있어요.',
  },
  generating_loops: {
    title: '공부하는 영상을 만들고 있어요',
    body: '공부하는 모습과 쉬는 모습을 짧은 영상으로 만드는 중이에요. 컴퓨터 성능에 따라 시간이 꽤 걸릴 수 있어요.',
  },
}

export default function CharacterPage() {
  const { characterId = '' } = useParams()
  const navigate = useNavigate()
  const [character, setCharacter] = useState<CharacterDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [repicking, setRepicking] = useState(false)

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

  if (!character) {
    return (
      <section className="page">
        {error ? <p className="notice is-error">{error}</p> : <p className="muted">불러오는 중이에요.</p>}
        <Link to="/" className="back-link">
          내 램플링으로 돌아가기
        </Link>
      </section>
    )
  }

  const busyMessage = BUSY_MESSAGE[character.status]
  const figures = character.assets.filter((asset) => asset.type === 'figure')

  return (
    <section className="page character-page">
      <Link to="/" className="back-link">
        내 램플링으로 돌아가기
      </Link>

      <header className="character-header">
        <div>
          <h1>{character.name}</h1>
          <p className="muted">{STATUS_LABEL[character.status]}</p>
        </div>
        <button type="button" className="button-ghost" onClick={() => void remove()}>
          <Trash2 size={16} />
          삭제
        </button>
      </header>

      <StepIndicator status={character.status} jobs={character.jobs} />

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
          onConfirm={(profile) => void saveAndConfirm(profile)}
          onReanalyze={() => void run(() => api.regenerate(characterId, 'analyze'))}
        />
      )}

      {(character.status === 'pick_figure' || repicking) && (
        <FigurePicker
          figures={figures}
          pending={pending}
          onChoose={(assetId) => void run(() => api.chooseFigure(characterId, assetId))}
          onRegenerate={() => void run(() => api.regenerate(characterId, 'figure'))}
          onCancel={repicking ? () => setRepicking(false) : undefined}
        />
      )}

      {(character.status === 'review_loops' || character.status === 'ready') && !repicking && (
        <LoopPreview
          character={character}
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

      {character.status === 'ready' && (
        <div className="ready-card">
          <Check size={22} />
          <span>{character.name}의 공부방이 준비됐어요.</span>
          <Link to={`/study/${character.id}`} className="button-primary">
            같이 공부하기
          </Link>
        </div>
      )}
    </section>
  )
}
