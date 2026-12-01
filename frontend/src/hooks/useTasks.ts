import { useCallback } from 'react'

import { carryOver, createTask, moveTask, toggleTask, type Task } from '../lib/tasks'
import { usePersistentState } from './usePersistentState'

export function useTasks() {
  // 화면을 처음 열 때 날짜가 바뀌었으면 어제 끝낸 일을 정리한다.
  const [tasks, setTasks] = usePersistentState<Task[]>('tasks', [], (stored) => carryOver(stored, new Date()))
  const [currentId, setCurrentId] = usePersistentState<string | null>('tasks.current', null)

  const current = tasks.find((task) => task.id === currentId && !task.done) ?? null

  const add = useCallback(
    (text: string) => {
      const task = createTask(text)
      setTasks((prev) => [...prev, task])
      setCurrentId((id) => id ?? task.id)
    },
    [setTasks, setCurrentId],
  )

  /** 완료하면 true를 돌려준다. */
  const toggle = useCallback(
    (id: string): boolean => {
      const target = tasks.find((task) => task.id === id)
      const completing = Boolean(target && !target.done)
      setTasks((prev) => toggleTask(prev, id, new Date()))
      if (completing && id === currentId) {
        const next = tasks.find((task) => !task.done && task.id !== id)
        setCurrentId(next?.id ?? null)
      }
      return completing
    },
    [tasks, currentId, setTasks, setCurrentId],
  )

  const remove = useCallback(
    (id: string) => {
      setTasks((prev) => prev.filter((task) => task.id !== id))
      if (id === currentId) setCurrentId(null)
    },
    [currentId, setTasks, setCurrentId],
  )

  const move = useCallback((id: string, direction: -1 | 1) => setTasks((prev) => moveTask(prev, id, direction)), [setTasks])

  return { tasks, current, currentId: current?.id ?? null, add, toggle, remove, move, setCurrentId }
}
