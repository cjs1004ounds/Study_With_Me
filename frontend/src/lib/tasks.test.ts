import { describe, expect, it } from 'vitest'

import { carryOver, createTask, moveTask, toggleTask, type Task } from './tasks'

const today = new Date(2026, 11, 2, 10)

describe('tasks', () => {
  it('할 일을 만들 때 앞뒤 공백을 정리한다', () => {
    expect(createTask('  영어 단어 30개  ').text).toBe('영어 단어 30개')
  })

  it('완료하면 오늘 날짜를 기록하고, 다시 누르면 되돌린다', () => {
    const tasks = [createTask('수학')]
    const done = toggleTask(tasks, tasks[0].id, today)
    expect(done[0]).toMatchObject({ done: true, doneOn: '2026-12-02' })
    expect(toggleTask(done, tasks[0].id, today)[0]).toMatchObject({ done: false, doneOn: undefined })
  })

  it('날짜가 바뀌면 어제 끝낸 일만 정리한다', () => {
    const tasks: Task[] = [
      { id: 'a', text: '어제 끝낸 일', done: true, doneOn: '2026-12-01' },
      { id: 'b', text: '아직 못 한 일', done: false },
      { id: 'c', text: '오늘 끝낸 일', done: true, doneOn: '2026-12-02' },
    ]
    expect(carryOver(tasks, today).map((task) => task.id)).toEqual(['b', 'c'])
  })

  it('순서를 바꾼다', () => {
    const tasks: Task[] = ['a', 'b', 'c'].map((id) => ({ id, text: id, done: false }))
    expect(moveTask(tasks, 'b', -1).map((task) => task.id)).toEqual(['b', 'a', 'c'])
    expect(moveTask(tasks, 'c', 1).map((task) => task.id)).toEqual(['a', 'b', 'c'])
  })
})
