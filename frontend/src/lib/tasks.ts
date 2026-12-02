import { dayKey } from './sessions'

export interface Task {
  id: string
  text: string
  done: boolean
  /** 완료한 날 (YYYY-MM-DD) */
  doneOn?: string
}

export const MAX_TASK_LENGTH = 80

export function createTask(text: string): Task {
  return { id: crypto.randomUUID(), text: text.trim().slice(0, MAX_TASK_LENGTH), done: false }
}

/**
 * 날짜가 바뀌면 어제 끝낸 일은 정리하고, 아직 못 끝낸 일은 오늘로 넘긴다.
 */
export function carryOver(tasks: Task[], today: Date): Task[] {
  const key = dayKey(today)
  return tasks.filter((task) => !task.done || task.doneOn === key)
}

export function toggleTask(tasks: Task[], id: string, today: Date): Task[] {
  return tasks.map((task) =>
    task.id === id ? { ...task, done: !task.done, doneOn: task.done ? undefined : dayKey(today) } : task,
  )
}

/** 할 일 하나를 여러 개의 작은 할 일로 바꾼다. 원래 있던 자리에 순서대로 넣는다. */
export function splitTask(tasks: Task[], id: string, texts: string[]): Task[] {
  const index = tasks.findIndex((task) => task.id === id)
  const steps = texts.filter((text) => text.trim()).map(createTask)
  if (index < 0 || steps.length === 0) return tasks
  return [...tasks.slice(0, index), ...steps, ...tasks.slice(index + 1)]
}

export function moveTask(tasks: Task[], id: string, direction: -1 | 1): Task[] {
  const index = tasks.findIndex((task) => task.id === id)
  const target = index + direction
  if (index < 0 || target < 0 || target >= tasks.length) return tasks
  const next = [...tasks]
  ;[next[index], next[target]] = [next[target], next[index]]
  return next
}
