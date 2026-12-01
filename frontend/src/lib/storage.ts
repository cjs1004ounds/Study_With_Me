/** 브라우저 저장소(localStorage)를 안전하게 쓰기 위한 도우미 */

const PREFIX = 'swm.'

export function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(PREFIX + key)
    if (raw === null) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function saveJSON<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value))
  } catch {
    // 시크릿 모드나 저장 공간이 가득 찬 경우에는 저장하지 않고 넘어간다.
  }
}
