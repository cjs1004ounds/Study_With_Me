import type { BuddyPalette, RoomLook, StageClip } from './buddy'
import type { Asset, CharacterDetail } from './api'
import { DEMO_CHARACTER, type StudyCharacter, type VideoSource } from './characters'

const PALETTE_KEYS: (keyof BuddyPalette)[] = ['body', 'body_shade', 'highlight', 'cheek', 'leaf', 'ink']

function stageClip(value: unknown, url?: string): StageClip | null {
  const clip = value as Record<string, unknown> | null | undefined
  if (!clip) return null
  const numbers = [clip.width, clip.height, clip.edge, clip.center_x]
  if (!numbers.every((item) => typeof item === 'number' && Number.isFinite(item) && item > 0)) return null
  const [width, height, edge, centerX] = numbers as number[]
  // 책상선 근처를 정리하는 방식은 2번째부터 서버에서 한다.
  const finished = typeof clip.seam === 'number' && clip.seam >= 2
  return finished ? { url, width, height, edge, centerX, finished } : { url, width, height, edge, centerX }
}

/**
 * 배경을 지운 캐릭터가 있으면 방 장면에 앉힌다.
 * clips에는 배경을 뺀 영상의 주소를 넘긴다. 목록처럼 그림만 보여 줄 때는 넘기지 않는다.
 */
export function lookFromCutout(
  cutout: Asset | null | undefined,
  clips: { study?: string; rest?: string } = {},
): RoomLook | undefined {
  if (!cutout) return undefined
  const meta = cutout.meta ?? {}
  if (meta.style === 'stage') {
    const study = stageClip(meta.study, clips.study)
    const rest = stageClip(meta.break, clips.rest) ?? study
    if (study && rest) return { kind: 'stage', still: cutout.url, study, rest }
  }
  const palette = meta.palette as Partial<BuddyPalette> | undefined
  if (meta.style === 'blob' && palette && PALETTE_KEYS.every((key) => typeof palette[key] === 'string')) {
    return { kind: 'blob', palette: palette as BuddyPalette }
  }
  return { kind: 'cutout', url: cutout.url }
}

function loopSource(assets: Asset[], type: Asset['type']): VideoSource {
  const loops = assets.filter((asset) => asset.type === type && asset.selected)
  return {
    webm: loops.find((asset) => asset.content_type === 'video/webm')?.url,
    mp4: loops.find((asset) => asset.content_type === 'video/mp4')?.url,
  }
}

export function selectedAsset(character: CharacterDetail, type: Asset['type']): Asset | undefined {
  return [...character.assets].reverse().find((asset) => asset.type === type && asset.selected)
}

/** 서버의 캐릭터 정보를 공부 화면에서 쓰는 형태로 바꾼다. */
export function toStudyCharacter(character: CharacterDetail): StudyCharacter {
  const lines = character.profile?.lines
  // 비어 있거나 예전 프로필이라 없는 대사는 기본 대사로 채운다.
  const pick = (key: keyof StudyCharacter['lines']) => {
    const written = lines?.[key]?.filter(Boolean) ?? []
    return written.length ? written : DEMO_CHARACTER.lines[key]
  }

  const studyLoop = loopSource(character.assets, 'study_loop')
  const breakLoop = loopSource(character.assets, 'break_loop')
  const look = lookFromCutout(selectedAsset(character, 'cutout'), { study: studyLoop.mp4, rest: breakLoop.mp4 })
  // 배경을 뺀 영상은 방 안에서만 쓸 수 있다. 화면 전체에 트는 영상으로는 넘기지 않는다.
  const staged = look?.kind === 'stage'

  return {
    id: character.id,
    name: character.name,
    studyLoop: staged ? {} : studyLoop,
    breakLoop: staged ? {} : breakLoop,
    poster: selectedAsset(character, 'poster')?.url ?? character.poster_url ?? undefined,
    icon: selectedAsset(character, 'icon')?.url ?? character.icon_url ?? undefined,
    look,
    theme: character.theme,
    lines: {
      start: pick('start'),
      rest: pick('rest'),
      resume: pick('resume'),
      finish: pick('finish'),
      task_done: pick('task_done'),
    },
  }
}

export const THEME_OPTIONS = [
  { id: 'my-room', label: '내 방', hint: '스탠드 불빛과 밤 창문', colors: ['#2f3b5c', '#e7d3bc', '#ffd89a'] },
  { id: 'classroom', label: '교실', hint: '칠판과 시계가 있는 교실', colors: ['#3d5a4a', '#ded6be', '#8a6a48'] },
  { id: 'cafe', label: '카페', hint: '따뜻한 조명과 메뉴판', colors: ['#3a2a22', '#d6baa0', '#f3d08a'] },
  { id: 'library', label: '도서관', hint: '책장이 가득한 조용한 곳', colors: ['#8a6a48', '#cec4b0', '#5b7db1'] },
] as const

export const BUSY_STATUSES: CharacterDetail['status'][] = ['analyzing', 'generating_figure', 'generating_loops']
