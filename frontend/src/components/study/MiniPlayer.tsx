import { Pause, Play } from 'lucide-react'
import { createPortal } from 'react-dom'

import type { VideoSource } from '../../lib/characters'
import { PHASE_LABEL, formatClock, type Phase, type TimerStatus } from '../../lib/timer'
import SeamlessLoop from './SeamlessLoop'

interface Props {
  container: HTMLElement
  src: VideoSource
  poster?: string
  phase: Phase
  status: TimerStatus
  remainingMs: number
  progress: number
  currentTask?: string
  onToggle: () => void
}

/** 작은 창에 띄우는 캐릭터와 타이머 */
export default function MiniPlayer({
  container,
  src,
  poster,
  phase,
  status,
  remainingMs,
  progress,
  currentTask,
  onToggle,
}: Props) {
  return createPortal(
    <div className={`pip ${phase !== 'focus' ? 'is-break' : ''}`}>
      <SeamlessLoop src={src} poster={poster} className="pip-video" />
      <div className="pip-overlay">
        <div className="pip-info">
          <span className="pip-phase">{PHASE_LABEL[phase]}</span>
          <span className="pip-clock">{formatClock(remainingMs)}</span>
          {currentTask && <span className="pip-task">{currentTask}</span>}
        </div>
        <button
          type="button"
          className="pip-toggle"
          onClick={onToggle}
          aria-label={status === 'running' ? '일시정지' : '시작'}
        >
          {status === 'running' ? <Pause size={18} /> : <Play size={18} />}
        </button>
      </div>
      <div className="pip-progress">
        <span style={{ transform: `scaleX(${progress})` }} />
      </div>
    </div>,
    container,
  )
}
