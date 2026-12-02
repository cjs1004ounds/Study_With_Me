import { describe, expect, it } from 'vitest'

import { DEMO_CHARACTER, goalLine, speaksPolitely, unlockLine, type CharacterLines } from './characters'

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

describe('알리는 말', () => {
  const polite = lines(['오늘도 같이 해 봐요.', '잠깐 쉬어요.'])
  const casual = lines(['오늘도 같이 하자.', '좀 쉬자.'])

  it('소품이 생겼다는 말을 말투와 받침에 맞춘다', () => {
    expect(unlockLine(polite, ['줄전구'])).toBe('방에 줄전구가 생겼어요! 꾸미기에서 볼 수 있어요.')
    expect(unlockLine(casual, ['액자', '지구본'])).toBe('방에 액자, 지구본이 생겼어! 꾸미기에서 볼 수 있어.')
  })

  it('목표를 채웠다는 말을 말투에 맞춘다', () => {
    expect(goalLine(polite)).toBe('오늘 목표를 다 채웠어요! 정말 잘했어요.')
    expect(goalLine(casual)).toBe('오늘 목표 다 채웠어! 진짜 잘했어.')
  })
})
