import type { CharacterDetail } from '../../lib/api'
import { toStudyCharacter } from '../../lib/characterAssets'
import type { CreationCopy } from '../../lib/creationCopy'
import RoomThumb from '../room/RoomThumb'
import SeamlessLoop from '../study/SeamlessLoop'

interface Props {
  character: CharacterDetail
  copy: CreationCopy['loops']
  pending: boolean
  onApprove: () => void
  onRegenerateLoops: () => void
  onRepick: () => void
}

export default function LoopPreview({ character, copy, pending, onApprove, onRegenerateLoops, onRepick }: Props) {
  const study = toStudyCharacter(character)
  const reviewing = character.status === 'review_loops'
  // 배경을 뺀 영상은 방에 앉은 모습으로 보여 줘야 한다.
  const staged = study.look?.kind === 'stage'

  return (
    <div className="panel-card">
      <header className="panel-card-header">
        <h2>{reviewing ? '영상을 확인해 주세요' : '공부방 영상'}</h2>
        <p className="muted">{reviewing ? copy.reviewBody : copy.readyBody}</p>
      </header>

      <div className="loop-grid">
        <figure>
          {staged ? (
            <div className="loop-frame">
              <RoomThumb look={study.look!} name={character.name} live mode="focus" />
            </div>
          ) : (
            <SeamlessLoop src={study.studyLoop} poster={study.poster} className="loop-frame" />
          )}
          <figcaption>집중할 때</figcaption>
        </figure>
        <figure>
          {staged ? (
            <div className="loop-frame">
              <RoomThumb look={study.look!} name={character.name} live mode="break" />
            </div>
          ) : (
            <SeamlessLoop src={study.breakLoop} poster={study.poster} className="loop-frame" />
          )}
          <figcaption>쉴 때</figcaption>
        </figure>
      </div>

      <div className="form-actions">
        {copy.repick && (
          <button type="button" className="button-ghost" disabled={pending} onClick={onRepick}>
            {copy.repick}
          </button>
        )}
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
