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
 * 영상에서는 손이 책상 뒤쪽 끝에 걸쳐 있어서, 조금 내려야 손이 공책 위에 놓인다.
 * 몸의 아랫선도 같이 내려오므로 조금만 내린다. 더 내리면 몸이 책상 위에 얹힌 것처럼 보인다.
 */
export const SEAT_DROP = 4
/**
 * 손이 종이 위에 놓이도록 공책을 책상 뒤쪽으로 당긴다.
 * 공책 위쪽 끝(674)이 몸의 아랫선(책상선 + SEAT_DROP)과 딱 맞게 한다.
 * 더 당기면 몸이 공책 위쪽을 덮어서 공책이 잘린 것처럼 보인다.
 */
export const NOTEBOOK_SHIFT = 674 - DESK_EDGE_Y - SEAT_DROP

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
