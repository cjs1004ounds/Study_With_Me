import type { CharacterStatus, Job } from '../../lib/api'

const STEPS = [
  { id: 'analyze', label: '분석' },
  { id: 'profile', label: '프로필 확인' },
  { id: 'figure', label: '피규어 선택' },
  { id: 'loops', label: '영상 확인' },
  { id: 'ready', label: '완성' },
] as const

const STATUS_STEP: Record<CharacterStatus, number> = {
  draft: 0,
  analyzing: 0,
  review_profile: 1,
  generating_figure: 2,
  pick_figure: 2,
  generating_loops: 3,
  review_loops: 3,
  ready: 4,
  failed: 0,
}

const JOB_STEP: Record<Job['step'], number> = { analyze: 0, figure: 2, loops: 3 }

interface Props {
  status: CharacterStatus
  jobs: Job[]
}

export default function StepIndicator({ status, jobs }: Props) {
  let current = STATUS_STEP[status]
  if (status === 'failed') {
    const failed = [...jobs].reverse().find((job) => job.status === 'failed')
    current = failed ? JOB_STEP[failed.step] : 0
  }

  return (
    <ol className="steps" aria-label="만들기 단계">
      {STEPS.map((step, index) => {
        const state = index < current || status === 'ready' ? 'done' : index === current ? 'current' : 'todo'
        return (
          <li key={step.id} className={`step is-${state} ${status === 'failed' && index === current ? 'is-error' : ''}`}>
            <span className="step-dot">{index + 1}</span>
            <span className="step-label">{step.label}</span>
          </li>
        )
      })}
    </ol>
  )
}
