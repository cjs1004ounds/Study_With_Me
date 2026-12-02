import { describe, expect, it } from 'vitest'

import { MAX_TALK_LENGTH } from './talk'
import { talkPrompts, type TalkMoment } from './talkPrompts'

describe('talkPrompts', () => {
  it('상황마다 보낼 수 있는 말이 있고, 길이 제한 안에 든다', () => {
    for (const moment of ['idle', 'focus', 'break'] as TalkMoment[]) {
      const prompts = talkPrompts(moment)
      expect(prompts.length).toBeGreaterThanOrEqual(2)
      expect(new Set(prompts).size).toBe(prompts.length)
      for (const prompt of prompts) expect(prompt.length).toBeLessThanOrEqual(MAX_TALK_LENGTH)
    }
  })
})
