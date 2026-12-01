import { describe, expect, it } from 'vitest'

import { josa } from './korean'

describe('josa', () => {
  it('받침에 따라 조사를 고른다', () => {
    expect(josa('귤이', '이', '가')).toBe('귤이가')
    expect(josa('곰돌', '이', '가')).toBe('곰돌이')
    expect(josa('모찌', '과', '와')).toBe('모찌와')
    expect(josa('곰돌', '과', '와')).toBe('곰돌과')
    expect(josa('Mochi', '이', '가')).toBe('Mochi가')
  })
})
