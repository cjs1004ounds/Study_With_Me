/** 방 장면에 앉는 캐릭터의 모습 */

export interface BuddyPalette {
  body: string
  body_shade: string
  highlight: string
  cheek: string
  leaf: string
  ink: string
}

export type BuddyMode = 'focus' | 'idle' | 'break'

/** 기본 캐릭터 귤이 */
export const TANGERINE: BuddyPalette = {
  body: '#f5a04a',
  body_shade: '#d9792c',
  highlight: '#ffc98c',
  cheek: '#f27d6b',
  leaf: '#5f9e5a',
  ink: '#33261f',
}

/** 배경을 뺀 캐릭터 영상 하나. 크기와 위치는 잘라 낸 영상 기준 픽셀이다. */
export interface StageClip {
  /** 색과 투명도를 위아래로 쌓은 영상. 목록처럼 그림만 필요한 곳에서는 없다. */
  url?: string
  width: number
  height: number
  /** 책상 뒤쪽 선의 높이. 이 선을 방의 책상선에 맞춘다. */
  edge: number
  /** 캐릭터 가운데의 가로 위치 */
  centerX: number
  /** 배경을 뺄 때 책상선 근처까지 정리해 둔 영상인지. 아니면 화면에서 따로 손본다. */
  finished?: boolean
}

/**
 * blob: 색만 바꿔서 화면에서 직접 그린다.
 * cutout: 배경을 지운 그림을 앉힌다.
 * stage: 배경을 뺀 영상을 책상 뒤에 앉힌다. still은 움직이지 않는 첫 장면이다.
 */
export type RoomLook =
  | { kind: 'blob'; palette: BuddyPalette }
  | { kind: 'cutout'; url: string }
  | { kind: 'stage'; still: string; study: StageClip; rest: StageClip }
