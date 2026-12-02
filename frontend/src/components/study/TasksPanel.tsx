import { ArrowDown, ArrowUp, Crosshair, ListTree, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'

import { MAX_TASK_LENGTH, type Task } from '../../lib/tasks'

interface Props {
  tasks: Task[]
  currentId: string | null
  onAdd: (text: string) => void
  onToggle: (id: string) => void
  onRemove: (id: string) => void
  onMove: (id: string, direction: -1 | 1) => void
  onFocus: (id: string | null) => void
  /** 할 일을 작은 단계로 나눠 주는 기능. 쓸 수 없으면 주지 않는다. */
  onSuggestSteps?: (text: string) => Promise<string[]>
  onSplit?: (id: string, steps: string[]) => void
}

type Suggestion =
  | { id: string; status: 'loading' }
  | { id: string; status: 'ready'; steps: string[] }
  | { id: string; status: 'error'; message: string }

export default function TasksPanel({
  tasks,
  currentId,
  onAdd,
  onToggle,
  onRemove,
  onMove,
  onFocus,
  onSuggestSteps,
  onSplit,
}: Props) {
  const [text, setText] = useState('')
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null)
  const canSplit = Boolean(onSuggestSteps && onSplit)

  const suggest = async (id: string, taskText: string) => {
    if (!onSuggestSteps) return
    setSuggestion({ id, status: 'loading' })
    try {
      const steps = await onSuggestSteps(taskText)
      setSuggestion((current) => (current?.id === id ? { id, status: 'ready', steps } : current))
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : '할 일을 나누지 못했어요. 잠시 후 다시 해 주세요.'
      setSuggestion((current) => (current?.id === id ? { id, status: 'error', message } : current))
    }
  }
  const remaining = tasks.filter((task) => !task.done).length

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!text.trim()) return
    onAdd(text)
    setText('')
  }

  return (
    <div className="tasks-panel">
      <form className="task-form" onSubmit={submit}>
        <input
          className="task-input"
          value={text}
          maxLength={MAX_TASK_LENGTH}
          onChange={(event) => setText(event.target.value)}
          placeholder="오늘 할 일을 적고 Enter"
          aria-label="할 일 추가"
        />
      </form>

      {tasks.length === 0 ? (
        <p className="tasks-empty">
          할 일을 작게 나눠 적어 두면 시작하기가 훨씬 쉬워요.
          <br />
          예: 영어 단어 30개, 수학 문제 10개
        </p>
      ) : (
        <>
          <p className="tasks-count">
            {remaining === 0 ? '오늘 할 일을 모두 끝냈어요.' : `남은 할 일 ${remaining}개`}
          </p>
          <ul className="task-list">
            {tasks.map((task, index) => (
              <li key={task.id} className={`task ${task.done ? 'is-done' : ''} ${currentId === task.id ? 'is-current' : ''}`}>
                <label className="task-check">
                  <input type="checkbox" checked={task.done} onChange={() => onToggle(task.id)} />
                  <span>{task.text}</span>
                </label>
                <div className="task-actions">
                  {!task.done && canSplit && (
                    <button
                      type="button"
                      className="task-action"
                      onClick={() => void suggest(task.id, task.text)}
                      disabled={suggestion?.id === task.id && suggestion.status === 'loading'}
                      aria-label="작은 단계로 나누기"
                      title="작은 단계로 나누기"
                    >
                      <ListTree size={15} />
                    </button>
                  )}
                  {!task.done && (
                    <button
                      type="button"
                      className="task-action"
                      onClick={() => onFocus(currentId === task.id ? null : task.id)}
                      aria-label={currentId === task.id ? '지금 하는 일에서 빼기' : '지금 하는 일로 정하기'}
                      title={currentId === task.id ? '지금 하는 일에서 빼기' : '지금 하는 일로 정하기'}
                    >
                      <Crosshair size={15} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="task-action"
                    onClick={() => onMove(task.id, -1)}
                    disabled={index === 0}
                    aria-label="위로"
                  >
                    <ArrowUp size={15} />
                  </button>
                  <button
                    type="button"
                    className="task-action"
                    onClick={() => onMove(task.id, 1)}
                    disabled={index === tasks.length - 1}
                    aria-label="아래로"
                  >
                    <ArrowDown size={15} />
                  </button>
                  <button type="button" className="task-action" onClick={() => onRemove(task.id)} aria-label="삭제">
                    <Trash2 size={15} />
                  </button>
                </div>
                {suggestion?.id === task.id && (
                  <div className="task-split">
                    {suggestion.status === 'loading' && <p role="status">작은 단계로 나누고 있어요</p>}
                    {suggestion.status === 'error' && <p role="alert">{suggestion.message}</p>}
                    {suggestion.status === 'ready' && (
                      <>
                        <p>이렇게 나눠 볼까요?</p>
                        <ol>
                          {suggestion.steps.map((step) => (
                            <li key={step}>{step}</li>
                          ))}
                        </ol>
                      </>
                    )}
                    <div className="task-split-actions">
                      {suggestion.status === 'ready' && (
                        <button
                          type="button"
                          className="button-primary"
                          onClick={() => {
                            onSplit?.(task.id, suggestion.steps)
                            setSuggestion(null)
                          }}
                        >
                          이 단계들로 바꾸기
                        </button>
                      )}
                      {suggestion.status !== 'loading' && (
                        <button type="button" className="button-secondary" onClick={() => setSuggestion(null)}>
                          {suggestion.status === 'ready' ? '그대로 두기' : '닫기'}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
