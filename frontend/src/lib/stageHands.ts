/**
 * 영상 캐릭터의 책상선 근처를 그릴 때 쓰는 값들. (StageVideo)
 *
 * 몸과 머리카락은 책상선에서 반듯하게 끊고, 책상 앞으로 나온 손과 소매만 그 아래까지 그린다.
 */

/**
 * 영상의 책상선보다 이만큼 위에서 몸을 끊는다 (영상 픽셀).
 * 영상에서 책상을 뺀 경계는 책상선 바로 위 몇 줄에서 장면마다 흔들려서, 그 줄들이 보이지 않게 한다.
 */
export const CUT_ABOVE_EDGE = 6

/**
 * 손이 있는지 볼 두 높이 (책상선에서 아래로 몇 칸인지).
 * 책상선 바로 아래는 지우다 남은 선이 있을 수 있어서 조금 띄우고, 손등 높이 안에서 두 곳을 본다.
 */
export function reachRows(height: number): [number, number] {
  const near = Math.max(2, Math.round(height * 0.006))
  const far = Math.max(near + 2, Math.round(height * 0.014))
  return [near, far]
}
