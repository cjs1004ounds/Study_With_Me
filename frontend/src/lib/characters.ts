import { TANGERINE, type RoomLook } from './buddy'
import { josa } from './korean'

export interface VideoSource {
  webm?: string
  mp4?: string
}

export interface CharacterLines {
  /** 집중을 시작할 때 */
  start: string[]
  /** 쉬는 시간이 시작될 때 */
  rest: string[]
  /** 쉬는 시간이 끝나고 다시 집중할 때 */
  resume: string[]
  /** 오늘 공부를 마칠 때 */
  finish: string[]
  /** 할 일 하나를 끝냈을 때 */
  task_done: string[]
}

export interface StudyCharacter {
  id: string
  name: string
  studyLoop: VideoSource
  breakLoop: VideoSource
  poster?: string
  icon?: string
  /** 방 장면에 앉힐 모습. 없으면 영상으로만 보여 준다. */
  look?: RoomLook
  /** 캐릭터를 만들 때 고른 공부 장소 */
  theme?: string
  lines: CharacterLines
}

const placeholder = (file: string) => `${import.meta.env.BASE_URL}placeholder/${file}`

export const DEMO_CHARACTER: StudyCharacter = {
  id: 'demo',
  name: '귤이',
  // 기본 캐릭터는 방 장면으로만 보여 주므로 영상이 없다.
  studyLoop: {},
  breakLoop: {},
  poster: placeholder('poster.jpg'),
  icon: placeholder('icon.png'),
  look: { kind: 'blob', palette: TANGERINE },
  theme: 'my-room',
  lines: {
    start: ['오늘도 같이 해 보자.', '나도 옆에서 같이 할게.', '천천히, 하나씩 해 보자.'],
    rest: ['여기까지 잘했어. 잠깐 쉬자.', '물 한 잔 마시고 오자.', '어깨 한 번 쭉 펴 볼까?'],
    resume: ['다시 시작해 볼까?', '조금만 더 같이 해 보자.', '좋아, 이어서 가 보자.'],
    finish: ['오늘 정말 수고했어.', '오늘 한 만큼 분명히 남아 있을 거야.', '푹 쉬고 내일 또 보자.'],
    task_done: ['하나 끝냈다! 잘했어.', '좋아, 다음 것도 같이 해 보자.', '착착 해내고 있네.', '방금 거 정말 잘했어.'],
  },
}

const POLITE_ENDING = /(요|죠|니다|니까)[.!?~…\s]*$/

/** 캐릭터가 존댓말을 쓰는지 대사를 보고 판단한다. 화면에 고정된 말을 말투에 맞출 때 쓴다. */
export function speaksPolitely(lines: CharacterLines): boolean {
  const all = [...lines.start, ...lines.rest, ...lines.resume, ...lines.finish, ...lines.task_done]
  if (all.length === 0) return false
  const polite = all.filter((line) => POLITE_ENDING.test(line.trim())).length
  return polite * 2 > all.length
}

/** 공부 시간이 쌓여서 방에 새 소품이 생겼다고 알리는 말 */
export function unlockLine(lines: CharacterLines, names: string[]): string {
  const news = josa(names.join(', '), '이', '가')
  return speaksPolitely(lines)
    ? `방에 ${news} 생겼어요! 꾸미기에서 볼 수 있어요.`
    : `방에 ${news} 생겼어! 꾸미기에서 볼 수 있어.`
}

/** 오늘 목표 시간을 채웠을 때 하는 말 */
export function goalLine(lines: CharacterLines): string {
  return speaksPolitely(lines) ? '오늘 목표를 다 채웠어요! 정말 잘했어요.' : '오늘 목표 다 채웠어! 진짜 잘했어.'
}

export function pickLine(lines: string[]): string {
  return lines[Math.floor(Math.random() * lines.length)] ?? ''
}
