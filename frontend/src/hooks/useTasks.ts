import { useCallback } from 'react'

import { carryOver, createTask, moveTask, splitTask, toggleTask, type Task } from '../lib/tasks'
import { usePersistentState } from './usePersistentState'

const NONE = 'none'

export function useTasks() {
  // 화면을 처음 열 때 날짜가 바뀌었으면 어제 끝낸 일을 정리한다.
  const [tasks, setTasks] = usePersistentState<Task[]>('tasks', [], (stored) => carryOver(stored, new Date()))
  // null: 따로 고르지 않음 (남은 일 중 첫 번째를 보여 줌), NONE: 일부러 비워 둠
  const [currentId, setCurrentId] = usePersistentState<string | null>('tasks.current', null)

  const picked = tasks.find((task) => task.id === currentId && !task.done)
  const current = picked ?? (currentId === NONE ? null : (tasks.find((task) => !task.done) ?? null))

  const add = useCallback(
    (text: string) => {
      const task = createTask(text)
      setTasks((prev) => [...prev, task])
      setCurrentId((id) => (id === NONE ? task.id : id))
    },
    [setTasks, setCurrentId],
  )

  /** 완료하면 true를 돌려준다. */
  const toggle = useCallback(
    (id: string): boolean => {
      const target = tasks.find((task) => task.id === id)
      const completing = Boolean(target && !target.done)
      setTasks((prev) => toggleTask(prev, id, new Date()))
      // 지금 하는 일을 끝내면 남은 일 중 첫 번째로 넘어간다.
      if (completing && id === current?.id) setCurrentId(null)
      return completing
    },
    [tasks, current, setTasks, setCurrentId],
  )

  const remove = useCallback(
    (id: string) => {
      setTasks((prev) => prev.filter((task) => task.id !== id))
      if (id === currentId) setCurrentId(null)
    },
    [currentId, setTasks, setCurrentId],
  )

  /** 할 일 하나를 작은 단계들로 바꾼다. */
  const split = useCallback(
    (id: string, texts: string[]) => {
      setTasks((prev) => splitTask(prev, id, texts))
      // 나눈 일이 지금 하는 일이었으면 첫 단계로 넘어가게 한다.
      if (id === currentId) setCurrentId(null)
    },
    [currentId, setTasks, setCurrentId],
  )

  const move = useCallback((id: string, direction: -1 | 1) => setTasks((prev) => moveTask(prev, id, direction)), [setTasks])

  const focus = useCallback((id: string | null) => setCurrentId(id ?? NONE), [setCurrentId])

  return { tasks, current, currentId: current?.id ?? null, add, toggle, remove, move, split, setCurrentId: focus }
}
