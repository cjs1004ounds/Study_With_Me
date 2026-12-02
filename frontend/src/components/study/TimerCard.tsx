import { Pause, Play, RotateCcw, SkipForward } from 'lucide-react'

import { PHASE_LABEL, formatClock, type Phase, type TimerStatus } from '../../lib/timer'

interface Props {
  phase: Phase
  status: TimerStatus
  remainingMs: number
  progress: number
  completedFocus: number
  longBreakEvery: number
  icon?: string
  characterName: string
  restTip?: string
  onStart: () => void
  onPause: () => void
  onSkip: () => void
  onReset: () => void
}

export default function TimerCard({
  phase,
  status,
  remainingMs,
  progress,
  completedFocus,
  longBreakEvery,
  icon,
  characterName,
  restTip,
  onStart,
  onPause,
  onSkip,
  onReset,
}: Props) {
  const isBreak = phase !== 'focus'
  const cycleSize = Math.max(1, longBreakEvery)
  const doneInCycle = completedFocus % cycleSize
  const primaryLabel = status === 'running' ? '일시정지' : status === 'paused' ? '계속하기' : '시작하기'

  return (
    <section className={`timer-card ${isBreak ? 'is-break' : ''}`} aria-label="타이머">
      <header className="timer-card-header">
        {icon ? (
          <img className="timer-card-icon" src={icon} alt={characterName} />
        ) : (
          <span className="timer-card-icon is-empty" aria-hidden="true" />
        )}
        <div className="timer-card-title">
          <span className="timer-card-phase">{PHASE_LABEL[phase]}</span>
          <span className="timer-card-cycle" role="img" aria-label={`${cycleSize}번 중 ${doneInCycle}번 완료`}>
            {Array.from({ length: cycleSize }, (_, index) => (
              <span key={index} className={`cycle-dot ${index < doneInCycle ? 'is-done' : ''}`} />
            ))}
          </span>
        </div>
      </header>

      <p className="timer-card-clock" aria-live="off">
        {formatClock(remainingMs)}
      </p>

      <div className="timer-card-progress" role="progressbar" aria-label="이번 구간 진행" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
        <span style={{ transform: `scaleX(${progress})` }} />
      </div>

      {isBreak && restTip && <p className="timer-card-tip">{restTip}</p>}

      <div className="timer-card-actions">
        <button
          type="button"
          className="button-primary timer-card-main"
          onClick={status === 'running' ? onPause : onStart}
        >
          {status === 'running' ? <Pause size={18} /> : <Play size={18} />}
          {primaryLabel}
        </button>
        <button type="button" className="icon-button" onClick={onSkip} title="다음 구간으로" aria-label="다음 구간으로">
          <SkipForward size={18} />
        </button>
        <button
          type="button"
          className="icon-button"
          onClick={onReset}
          disabled={status === 'idle' && progress === 0}
          title="이 구간 처음부터"
          aria-label="이 구간 처음부터"
        >
          <RotateCcw size={18} />
        </button>
      </div>
    </section>
  )
}
