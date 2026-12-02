import { describe, expect, it } from 'vitest'

import type { CharacterDetail, CharacterProfile } from './api'
import { toStudyCharacter } from './characterAssets'
import { DEMO_CHARACTER } from './characters'

const profile = (lines: CharacterProfile['lines']): CharacterProfile => ({
  summary: '',
  appearance: [],
  palette: { primary: '#000000', secondary: '#000000', accent: '#000000' },
  personality_keywords: [],
  speech_style: '다정한 존댓말',
  props: [],
  lines,
  image_prompt: '',
})

const character = (lines: CharacterProfile['lines']): CharacterDetail => ({
  id: 'c1',
  name: '마히루',
  theme: 'my-room',
  status: 'ready',
  icon_url: null,
  poster_url: null,
  created_at: '2026-12-01T00:00:00Z',
  personality: '',
  profile: profile(lines),
  error: null,
  assets: [],
  jobs: [],
})

describe('toStudyCharacter', () => {
  it('프로필에 적힌 대사를 그대로 쓴다', () => {
    const study = toStudyCharacter(
      character({ start: ['시작해요.'], rest: ['쉬어요.'], resume: ['다시 해요.'], finish: ['수고했어요.'], task_done: ['잘했어요.'] }),
    )

    expect(study.lines.start).toEqual(['시작해요.'])
    expect(study.lines.task_done).toEqual(['잘했어요.'])
  })

  it('예전 프로필에 없는 대사는 기본 대사로 채운다', () => {
    const study = toStudyCharacter(character({ start: ['시작해요.'], rest: [], resume: ['', ' '.trim()], finish: ['수고했어요.'] }))

    expect(study.lines.task_done).toEqual(DEMO_CHARACTER.lines.task_done)
    expect(study.lines.rest).toEqual(DEMO_CHARACTER.lines.rest)
    expect(study.lines.resume).toEqual(DEMO_CHARACTER.lines.resume)
  })
})
