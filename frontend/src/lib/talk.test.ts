import { describe, expect, it } from 'vitest'

import { TALK_LIMIT, appendTalk, cleanTalk, groupTalkByDay, talkTime, type TalkEntry } from './talk'

describe('appendTalk', () => {
  it('말을 뒤에 붙이고 시각을 적는다', () => {
    const now = new Date('2026-12-03T10:00:00')
    const entries = appendTalk([], 'buddy', '오늘도 같이 해 봐요.', now)
    expect(entries).toEqual([{ id: now.getTime(), at: now.toISOString(), from: 'buddy', text: '오늘도 같이 해 봐요.' }])
  })

  it('같은 순간에 두 번 붙여도 id가 겹치지 않는다', () => {
    const now = new Date('2026-12-03T10:00:00')
    const entries = appendTalk(appendTalk([], 'buddy', '하나', now), 'buddy', '둘', now)
    expect(entries[1].id).toBe(entries[0].id + 1)
  })

  it('정해 둔 수를 넘으면 오래된 것부터 지운다', () => {
    let entries: TalkEntry[] = []
    for (let i = 0; i < TALK_LIMIT + 5; i += 1) entries = appendTalk(entries, 'buddy', `말 ${i}`, new Date(1000 + i))
    expect(entries).toHaveLength(TALK_LIMIT)
    expect(entries[0].text).toBe('말 5')
  })
})

describe('cleanTalk', () => {
  it('형식이 맞는 것만 남긴다', () => {
    const good = appendTalk([], 'buddy', '안녕', new Date())
    expect(cleanTalk([...good, { id: 1, text: '시각이 없음' }, 'x'])).toEqual(good)
  })

  it('목록이 아니면 비운다', () => {
    expect(cleanTalk({ not: 'a list' })).toEqual([])
    expect(cleanTalk(null)).toEqual([])
  })
})

describe('groupTalkByDay', () => {
  it('날짜별로 묶고 오늘과 어제는 그렇게 적는다', () => {
    const at = (value: string): TalkEntry => ({ id: Date.parse(value), at: new Date(value).toISOString(), from: 'buddy', text: value })
    const days = groupTalkByDay(
      [at('2026-11-30T09:00:00'), at('2026-12-02T23:50:00'), at('2026-12-03T00:10:00'), at('2026-12-03T08:00:00')],
      new Date('2026-12-03T12:00:00'),
    )
    expect(days.map((day) => [day.label, day.entries.length])).toEqual([
      ['11월 30일', 1],
      ['어제', 1],
      ['오늘', 2],
    ])
  })
})

describe('talkTime', () => {
  it('오전과 오후를 붙여 적는다', () => {
    expect(talkTime(new Date('2026-12-03T00:05:00').toISOString())).toBe('오전 12:05')
    expect(talkTime(new Date('2026-12-03T15:07:00').toISOString())).toBe('오후 3:07')
  })
})
