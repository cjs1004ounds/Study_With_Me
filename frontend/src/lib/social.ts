/** 친구 화면에서 쓰는 작은 계산 */

/** 친구 코드를 읽기 쉽게 네 글자씩 끊는다. 예) ABCD 2345 */
export function formatCode(code: string): string {
  return code.length > 4 ? `${code.slice(0, 4)} ${code.slice(4)}` : code
}

/** 받은 사람이 열면 바로 친구 신청 화면으로 가는 주소 */
export function friendLink(code: string, origin: string = window.location.origin): string {
  return `${origin}/friends/add/${code}`
}

/** 예) 방금, 5분 전, 3시간 전, 2일 전 */
export function timeAgo(iso: string, now: number): string {
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000)
  if (!Number.isFinite(minutes) || minutes < 1) return '방금'
  if (minutes < 60) return `${minutes}분 전`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}시간 전`
  return `${Math.floor(hours / 24)}일 전`
}

/** 목표를 얼마나 채웠는지 0~1 */
export function goalRatio(seconds: number, goalMinutes: number): number {
  if (goalMinutes <= 0) return 0
  return Math.min(1, seconds / (goalMinutes * 60))
}

/** 사용자가 넣은 친구 코드에서 띄어쓰기와 기호를 빼고 대문자로 바꾼다. 링크를 통째로 붙여 넣어도 코드만 꺼낸다. */
export function normalizeCodeInput(value: string): string {
  const fromLink = value.match(/\/friends\/add\/([A-Za-z0-9]+)/)
  const raw = fromLink ? fromLink[1] : value
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

/** 공부방 초대 링크 */
export function roomLink(token: string, origin: string = window.location.origin): string {
  return `${origin}/rooms/join/${token}`
}

/** 예) 23시간 뒤, 40분 뒤 */
export function timeLeft(iso: string, now: number): string {
  const minutes = Math.max(0, Math.floor((Date.parse(iso) - now) / 60_000))
  if (minutes < 60) return `${minutes}분 뒤`
  return `${Math.floor(minutes / 60)}시간 뒤`
}

const ACTIVE_ROOM_KEY = 'room.active'

/** 공부 화면 위쪽에 같이 보여 줄 공부방. 공부방 화면에서 "여기서 공부하기"를 누르면 정해진다. */
export function activeRoomId(): string | null {
  try {
    return window.localStorage.getItem(ACTIVE_ROOM_KEY)
  } catch {
    return null
  }
}

export function setActiveRoomId(id: string | null): void {
  try {
    if (id) window.localStorage.setItem(ACTIVE_ROOM_KEY, id)
    else window.localStorage.removeItem(ACTIVE_ROOM_KEY)
  } catch {
    // 저장할 수 없으면 이번에만 쓴다.
  }
}
