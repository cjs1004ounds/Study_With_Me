import { describe, expect, it } from 'vitest'

import { DEMO_CHARACTER, speaksPolitely, type CharacterLines } from './characters'

const lines = (all: string[]): CharacterLines => ({ start: all, rest: [], resume: [], finish: [], task_done: [] })

describe('speaksPolitely', () => {
  it('존댓말 대사가 많으면 존댓말 캐릭터로 본다', () => {
    expect(speaksPolitely(lines(['오늘도 함께 힘내서 공부해 봐요.', '준비되셨나요? 차근차근 시작해요.', '곁에 있을게요!']))).toBe(true)
    expect(speaksPolitely(lines(['시작하겠습니다.', '준비되셨습니까?']))).toBe(true)
  })

  it('반말 대사가 많으면 반말 캐릭터로 본다', () => {
    expect(speaksPolitely(DEMO_CHARACTER.lines)).toBe(false)
    expect(speaksPolitely(lines(['시작하자냥.', '같이 하자!']))).toBe(false)
  })

  it('섞여 있으면 많은 쪽을 따르고, 대사가 없으면 반말로 본다', () => {
    expect(speaksPolitely(lines(['해 봐요.', '하자.', '가자.']))).toBe(false)
    expect(speaksPolitely(lines([]))).toBe(false)
  })
})
