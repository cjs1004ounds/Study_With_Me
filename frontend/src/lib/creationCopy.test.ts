import { describe, expect, it } from 'vitest'

import { creationCopy } from './creationCopy'

describe('creationCopy', () => {
  it('방식을 모르면 캐릭터 이미지 방식의 문구를 쓴다', () => {
    expect(creationCopy(undefined)).toBe(creationCopy('character'))
    expect(creationCopy(null).pictureStep).toBe('피규어 선택')
  })

  it('장면 방식에서는 피규어라는 말을 쓰지 않는다', () => {
    const copy = creationCopy('scene')
    const texts = [
      copy.pictureStep,
      ...Object.values(copy.status),
      ...Object.values(copy.busy).flatMap((message) => [message.title, message.body]),
      copy.profile.confirm,
      copy.picture.title,
      copy.picture.body,
      copy.picture.groupLabel,
      copy.picture.alt(0),
      copy.picture.confirm,
      copy.loops.reviewBody,
      copy.loops.readyBody,
    ]

    expect(texts.join(' ')).not.toMatch(/피규어|후보/)
  })

  it('캐릭터만 움직이는 방식에서는 그림을 다시 그릴 수 있다', () => {
    const copy = creationCopy('stage')

    expect(copy.pictureStep).toBe('그림 확인')
    expect(copy.picture.regenerate).toBe('다시 그리기')
    expect(copy.loops.repick).toBe('그림 다시 고르기')
  })

  it('장면 방식에서는 다시 만들거나 고를 그림이 없다', () => {
    const copy = creationCopy('scene')

    expect(copy.picture.regenerate).toBeNull()
    expect(copy.loops.repick).toBeNull()
  })

  it('캐릭터 이미지 방식에서는 후보를 다시 만들고 고를 수 있다', () => {
    const copy = creationCopy('character')

    expect(copy.picture.regenerate).toBe('후보 다시 만들기')
    expect(copy.loops.repick).toBe('다른 피규어 고르기')
  })
})
