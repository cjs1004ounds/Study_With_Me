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

/** blob: 색만 바꿔서 화면에서 직접 그린다. cutout: 배경을 지운 생성 이미지를 앉힌다. */
export type RoomLook = { kind: 'blob'; palette: BuddyPalette } | { kind: 'cutout'; url: string }
