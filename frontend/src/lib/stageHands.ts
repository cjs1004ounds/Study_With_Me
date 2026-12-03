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
 *
 * 책상선 바로 아래를 본다. 몸은 책상에 가려서 책상선 아래로는 거의 내려오지 않으므로(재 보니 0.2%),
 * 얕게 봐도 손과 구분된다. 깊이 보면 안 된다. 그림에 따라 손이 책상선 아래로 몇 칸밖에 내려오지 않는데,
 * 그런 손을 몸으로 잘못 봐서 손가락까지 책상선에서 잘라 버린다.
 */
export function reachRows(height: number): [number, number] {
  const near = Math.max(1, Math.round(height * 0.002))
  const far = near + Math.max(1, Math.round(height * 0.002))
  return [near, far]
}
