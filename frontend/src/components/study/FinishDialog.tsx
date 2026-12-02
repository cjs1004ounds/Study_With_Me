import { useEffect, useRef } from 'react'

import { formatDuration } from '../../lib/timer'

interface Props {
  open: boolean
  characterName: string
  /** 캐릭터의 마무리 인사. 비어 있으면 아직 쓰는 중이다. */
  line: string
  todaySeconds: number
  goalMinutes: number
  streak: number
  doneTasks: number
  onContinue: () => void
  onLeave: () => void
}

export default function FinishDialog({
  open,
  characterName,
  line,
  todaySeconds,
  goalMinutes,
  streak,
  doneTasks,
  onContinue,
  onLeave,
}: Props) {
  const dialogRef = useRef<HTMLDivElement>(null)

  // 창이 뜨면 초점을 창으로 옮긴다. 화면을 읽어 주는 도구가 창이 뜬 것을 알리고, Tab이 창 안에서 시작한다.
  useEffect(() => {
    if (open) dialogRef.current?.focus()
  }, [open])

  if (!open) return null
  const goalReached = todaySeconds >= goalMinutes * 60
  const ratio = Math.min(1, todaySeconds / (goalMinutes * 60))

  return (
    <div className="dialog-backdrop" role="presentation">
      <div ref={dialogRef} className="dialog" role="dialog" aria-modal="true" aria-labelledby="finish-title" tabIndex={-1}>
        <p className="dialog-eyebrow">{characterName}</p>
        <h2 id="finish-title" aria-busy={!line}>
          {line || <span className="finish-thinking" role="img" aria-label="인사를 쓰는 중" />}
        </h2>

        <dl className="finish-stats">
          <div>
            <dt>오늘 공부한 시간</dt>
            <dd>{todaySeconds < 60 ? '1분 미만' : formatDuration(todaySeconds * 1000)}</dd>
          </div>
          <div>
            <dt>연속 공부</dt>
            <dd>{streak > 0 ? `${streak}일째` : '오늘부터 시작'}</dd>
          </div>
          {doneTasks > 0 && (
            <div className="finish-wide">
              <dt>오늘 끝낸 일</dt>
              <dd>{doneTasks}개</dd>
            </div>
          )}
        </dl>

        <div
          className="goal-bar"
          role="progressbar"
          aria-label="하루 목표"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(ratio * 100)}
        >
          <span style={{ transform: `scaleX(${ratio})` }} />
        </div>
        <p className="muted goal-caption">
          {goalReached
            ? '오늘 목표를 채웠어요.'
            : `하루 목표 ${formatDuration(goalMinutes * 60_000)} 중 ${Math.round(ratio * 100)}%`}
        </p>

        <div className="dialog-actions">
          <button type="button" className="button-secondary" onClick={onContinue}>
            조금 더 하기
          </button>
          <button type="button" className="button-primary" onClick={onLeave}>
            마치기
          </button>
        </div>
      </div>
    </div>
  )
}
