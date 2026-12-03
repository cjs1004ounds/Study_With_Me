/**
 * 배경을 뺀 캐릭터 영상을 방의 책상 뒤에 앉히는 자리 계산.
 *
 * 방은 1600x900 좌표계로 그린다. 영상마다 잘라 낸 크기가 달라서,
 * 서버가 같이 준 책상선(edge)과 가운데(centerX)를 방의 책상선과 가운데에 맞춘다.
 */
import type { StageClip } from './buddy'

export const ROOM_W = 1600
export const ROOM_H = 900

/** 방 책상의 뒤쪽 선 */
export const DESK_EDGE_Y = 640
export const SEAT_CENTER_X = 800
/** 책상선에서 머리 꼭대기까지의 높이. 어떤 캐릭터든 이 높이로 앉힌다. */
export const SIT_HEIGHT = 413
/**
 * 캐릭터를 책상선보다 이만큼 아래로 내려 앉힌다.
 * 손이 책상 끝에 걸쳐 있으면 종이가 아니라 책상에 쓰는 것처럼 보여서, 손이 공책 위에 놓이도록 내린다.
 * 그만큼 몸도 책상 위로 내려오는데, 손이 지나가는 구간에서는 책상에 기댄 것처럼 두고 그 밖은 책상 뒤로 넘긴다. (StageVideo)
 * 많이 내릴수록 책상선 근처에서 손보는 부분이 커져서 어색해지므로 손이 첫 줄에 닿을 만큼만 내린다.
 * 움직이지 않는 그림은 이렇게 손볼 수 없어서 내리지 않는다.
 */
export const SEAT_DROP = 14
/** 손이 종이 위에 놓이도록 공책을 책상 끝까지 캐릭터 쪽으로 당긴다. */
export const NOTEBOOK_SHIFT = 32

export interface Box {
  left: number
  top: number
  width: number
  height: number
}

/** 공부 영상을 기준으로 정한 배율. 휴식 영상도 같은 배율로 그려야 크기가 바뀌지 않는다. */
export function stageScale(study: StageClip): number {
  if (!(study.edge > 0)) return 1
  return Math.min(1.6, Math.max(0.3, SIT_HEIGHT / study.edge))
}

/** 영상이 방에서 차지하는 자리 (방 좌표). drop만큼 책상선보다 아래로 내려 앉힌다. */
export function stageBox(clip: StageClip, scale: number, drop = 0): Box {
  return {
    left: SEAT_CENTER_X - clip.centerX * scale,
    top: DESK_EDGE_Y + drop - clip.edge * scale,
    width: clip.width * scale,
    height: clip.height * scale,
  }
}

/** 방 좌표를 방 크기에 대한 비율로 바꾼다. */
export function boxStyle(box: Box): { left: string; top: string; width: string; height: string } {
  const pct = (value: number, total: number) => `${(value / total) * 100}%`
  return {
    left: pct(box.left, ROOM_W),
    top: pct(box.top, ROOM_H),
    width: pct(box.width, ROOM_W),
    height: pct(box.height, ROOM_H),
  }
}
