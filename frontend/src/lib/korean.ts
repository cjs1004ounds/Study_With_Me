/**
 * 이름 뒤에 알맞은 조사를 붙인다.
 * 예) josa('귤이', '이', '가') → '귤이가', josa('곰돌', '이', '가') → '곰돌이'
 */
export function josa(word: string, withFinal: string, withoutFinal: string): string {
  const last = word.trim().slice(-1)
  if (!last) return word
  const code = last.charCodeAt(0)
  const isHangul = code >= 0xac00 && code <= 0xd7a3
  if (!isHangul) return `${word}${withoutFinal}`
  const hasFinal = (code - 0xac00) % 28 !== 0
  return `${word}${hasFinal ? withFinal : withoutFinal}`
}
