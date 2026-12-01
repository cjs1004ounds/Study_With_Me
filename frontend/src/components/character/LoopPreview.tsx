import type { CharacterDetail } from '../../lib/api'
import { toStudyCharacter } from '../../lib/characterAssets'
import SeamlessLoop from '../study/SeamlessLoop'

interface Props {
  character: CharacterDetail
  pending: boolean
  onApprove: () => void
  onRegenerateLoops: () => void
  onRepick: () => void
}

export default function LoopPreview({ character, pending, onApprove, onRegenerateLoops, onRepick }: Props) {
  const study = toStudyCharacter(character)
  const reviewing = character.status === 'review_loops'

  return (
    <div className="panel-card">
      <header className="panel-card-header">
        <h2>{reviewing ? '영상을 확인해 주세요' : '공부방 영상'}</h2>
        <p className="muted">
          {reviewing
            ? '반복 재생해 보고 어색한 부분이 없는지 확인해 주세요. 마음에 들지 않으면 영상만 다시 만들 수 있어요.'
            : '다른 모습이 필요하면 영상이나 피규어를 다시 만들 수 있어요.'}
        </p>
      </header>

      <div className="loop-grid">
        <figure>
          <SeamlessLoop src={study.studyLoop} poster={study.poster} className="loop-frame" />
          <figcaption>집중할 때</figcaption>
        </figure>
        <figure>
          <SeamlessLoop src={study.breakLoop} poster={study.poster} className="loop-frame" />
          <figcaption>쉴 때</figcaption>
        </figure>
      </div>

      <div className="form-actions">
        <button type="button" className="button-ghost" disabled={pending} onClick={onRepick}>
          다른 피규어 고르기
        </button>
        <button type="button" className="button-secondary" disabled={pending} onClick={onRegenerateLoops}>
          영상 다시 만들기
        </button>
        {reviewing && (
          <button type="button" className="button-primary" disabled={pending} onClick={onApprove}>
            이대로 완성하기
          </button>
        )}
      </div>
    </div>
  )
}
