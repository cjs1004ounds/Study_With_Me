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
/** 캐릭터의 손이 책상 끝에 놓이므로 공책을 그만큼 캐릭터 쪽으로 당긴다. */
export const NOTEBOOK_SHIFT = 26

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

/** 영상이 방에서 차지하는 자리 (방 좌표) */
export function stageBox(clip: StageClip, scale: number): Box {
  return {
    left: SEAT_CENTER_X - clip.centerX * scale,
    top: DESK_EDGE_Y - clip.edge * scale,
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
