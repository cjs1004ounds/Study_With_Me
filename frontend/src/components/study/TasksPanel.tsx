import { ArrowDown, ArrowUp, Crosshair, Trash2 } from 'lucide-react'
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
}

export default function TasksPanel({ tasks, currentId, onAdd, onToggle, onRemove, onMove, onFocus }: Props) {
  const [text, setText] = useState('')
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
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
