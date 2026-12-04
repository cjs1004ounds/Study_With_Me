import { describe, expect, it } from 'vitest'

import { formatCode, friendLink, goalRatio, normalizeCodeInput, roomLink, timeAgo, timeLeft } from './social'

describe('social helpers', () => {
  it('splits a friend code', () => {
    expect(formatCode('ABCD2345')).toBe('ABCD 2345')
    expect(friendLink('ABCD2345', 'https://lampling.study')).toBe('https://lampling.study/friends/add/ABCD2345')
  })

  it('says how long ago', () => {
    const now = Date.parse('2026-12-05T10:00:00Z')
    expect(timeAgo('2026-12-05T09:59:40Z', now)).toBe('방금')
    expect(timeAgo('2026-12-05T09:45:00Z', now)).toBe('15분 전')
    expect(timeAgo('2026-12-05T07:00:00Z', now)).toBe('3시간 전')
    expect(timeAgo('2026-12-03T10:00:00Z', now)).toBe('2일 전')
  })

  it('caps the goal ratio', () => {
    expect(goalRatio(3600, 120)).toBe(0.5)
    expect(goalRatio(9000, 120)).toBe(1)
    expect(goalRatio(100, 0)).toBe(0)
  })

  it('takes a code out of what was pasted', () => {
    expect(normalizeCodeInput(' abcd-2345 ')).toBe('ABCD2345')
    expect(normalizeCodeInput('https://lampling.study/friends/add/ABCD2345')).toBe('ABCD2345')
  })

  it('builds a room link and says when it expires', () => {
    expect(roomLink('abc_1', 'https://lampling.study')).toBe('https://lampling.study/rooms/join/abc_1')
    const now = Date.parse('2026-12-05T10:00:00Z')
    expect(timeLeft('2026-12-05T10:40:00Z', now)).toBe('40분 뒤')
    expect(timeLeft('2026-12-06T09:30:00Z', now)).toBe('23시간 뒤')
  })
})
