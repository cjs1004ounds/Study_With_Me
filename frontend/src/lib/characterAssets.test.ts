import { describe, expect, it } from 'vitest'

import type { CharacterDetail, CharacterProfile } from './api'
import { lookFromCutout, toStudyCharacter } from './characterAssets'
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

describe('lookFromCutout', () => {
  const cutout = (meta: Record<string, unknown>) => ({
    id: 'a1',
    type: 'cutout' as const,
    url: '/cutout.png',
    content_type: 'image/png',
    selected: true,
    meta,
  })
  const clip = { width: 584, height: 510, edge: 486, center_x: 292.5, fps: 24, frames: 124 }

  it('배경을 뺀 영상의 자리 정보를 읽는다', () => {
    const look = lookFromCutout(cutout({ style: 'stage', study: clip, break: { ...clip, height: 600, edge: 576 } }), {
      study: '/study.mp4',
      rest: '/break.mp4',
    })

    expect(look).toEqual({
      kind: 'stage',
      still: '/cutout.png',
      study: { url: '/study.mp4', width: 584, height: 510, edge: 486, centerX: 292.5 },
      rest: { url: '/break.mp4', width: 584, height: 600, edge: 576, centerX: 292.5 },
    })
  })

  it('책상선 근처까지 정리해 둔 영상인지 읽는다', () => {
    const look = lookFromCutout(cutout({ style: 'stage', study: { ...clip, seam: 2 }, break: clip }))

    expect(look?.kind === 'stage' && look.study.finished).toBe(true)
    expect(look?.kind === 'stage' && look.rest.finished).toBeUndefined()
  })

  it('목록에서는 영상 주소 없이 그림만으로 쓴다', () => {
    const look = lookFromCutout(cutout({ style: 'stage', study: clip, break: clip }))

    expect(look?.kind).toBe('stage')
    expect(look?.kind === 'stage' && look.study.url).toBeUndefined()
  })

  it('휴식 영상 정보가 없으면 공부 영상 정보를 쓴다', () => {
    const look = lookFromCutout(cutout({ style: 'stage', study: clip }), { study: '/study.mp4' })

    expect(look?.kind === 'stage' && look.rest.edge).toBe(486)
  })

  it('자리 정보가 깨져 있으면 그냥 그림으로 앉힌다', () => {
    expect(lookFromCutout(cutout({ style: 'stage', study: { ...clip, edge: 0 } }))).toEqual({
      kind: 'cutout',
      url: '/cutout.png',
    })
  })
})

describe('toStudyCharacter (배경을 뺀 영상)', () => {
  it('영상을 화면 전체에 트는 용도로는 넘기지 않는다', () => {
    const base = character({ start: [], rest: [], resume: [], finish: [] })
    const clip = { width: 584, height: 510, edge: 486, center_x: 292.5 }
    const asset = (type: 'cutout' | 'study_loop' | 'break_loop', url: string, content_type: string, meta: object | null) => ({
      id: url,
      type,
      url,
      content_type,
      selected: true,
      meta: meta as Record<string, unknown> | null,
    })
    const study = toStudyCharacter({
      ...base,
      assets: [
        asset('study_loop', '/study.mp4', 'video/mp4', null),
        asset('break_loop', '/break.mp4', 'video/mp4', null),
        asset('cutout', '/cutout.png', 'image/png', { style: 'stage', study: clip, break: clip }),
      ],
    })

    expect(study.studyLoop).toEqual({})
    expect(study.look?.kind === 'stage' && study.look.study.url).toBe('/study.mp4')
    expect(study.look?.kind === 'stage' && study.look.rest.url).toBe('/break.mp4')
  })
})
