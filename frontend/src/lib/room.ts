/** 공부방 장면의 꾸미기 설정과 시간대 계산 */

import type { StudyCharacter } from './characters'

export type TimeOfDay = 'dawn' | 'morning' | 'day' | 'sunset' | 'night'
export type TimeSetting = 'auto' | TimeOfDay
export type Weather = 'clear' | 'rain' | 'snow'
export type WeatherSetting = 'sound' | Weather
export type WallpaperId = 'oat' | 'sage' | 'sky' | 'lilac' | 'peach'
export type DeskId = 'oak' | 'walnut' | 'birch'
export type DecorId = 'plant' | 'clock' | 'note' | 'phone' | 'frame' | 'lights' | 'candle' | 'cat' | 'globe' | 'radio'

export interface RoomSettings {
  time: TimeSetting
  weather: WeatherSetting
  wallpaper: WallpaperId
  desk: DeskId
  lampOn: boolean
  /** 켜 둔 소품. 아직 열리지 않은 소품은 켜 둬도 보이지 않는다. */
  decor: DecorId[]
  /** 영상이 있는 캐릭터를 방 장면 대신 영상으로 볼지 */
  preferVideo: boolean
}

export const DEFAULT_ROOM: RoomSettings = {
  time: 'auto',
  weather: 'sound',
  wallpaper: 'oat',
  desk: 'oak',
  lampOn: true,
  decor: ['plant', 'clock', 'note', 'phone', 'frame', 'lights', 'candle', 'cat', 'globe', 'radio'],
  preferVideo: false,
}

export const TIME_OPTIONS: { id: TimeSetting; label: string }[] = [
  { id: 'auto', label: '지금 시간' },
  { id: 'dawn', label: '새벽' },
  { id: 'morning', label: '아침' },
  { id: 'day', label: '낮' },
  { id: 'sunset', label: '노을' },
  { id: 'night', label: '밤' },
]

export const WEATHER_OPTIONS: { id: WeatherSetting; label: string }[] = [
  { id: 'sound', label: '빗소리 따라' },
  { id: 'clear', label: '맑음' },
  { id: 'rain', label: '비' },
  { id: 'snow', label: '눈' },
]

export const WALLPAPERS: { id: WallpaperId; label: string; top: string; bottom: string }[] = [
  { id: 'oat', label: '귀리', top: '#ecdcc6', bottom: '#dcc5a8' },
  { id: 'sage', label: '세이지', top: '#d9dfca', bottom: '#c3ccb0' },
  { id: 'sky', label: '하늘', top: '#d6e1e6', bottom: '#bfcdd4' },
  { id: 'lilac', label: '라일락', top: '#e2d8e4', bottom: '#cdbfd2' },
  { id: 'peach', label: '복숭아', top: '#f1d9cb', bottom: '#e2c0ad' },
]

export const DESKS: { id: DeskId; label: string; top: string; front: string; edge: string; grain: string }[] = [
  { id: 'oak', label: '원목', top: '#b98256', front: '#8d5e3b', edge: '#cf9a6c', grain: '#a87248' },
  { id: 'walnut', label: '월넛', top: '#7c5539', front: '#5a3c28', edge: '#93694a', grain: '#6c4930' },
  { id: 'birch', label: '자작', top: '#ddc6a4', front: '#bfa47e', edge: '#ecd9bb', grain: '#cdb48f' },
]

export interface DecorInfo {
  id: DecorId
  label: string
  /** 누적 공부 시간(시간)이 이만큼 되면 열린다. */
  unlockHours: number
}

export const DECOR_ITEMS: DecorInfo[] = [
  { id: 'plant', label: '화분', unlockHours: 0 },
  { id: 'clock', label: '벽시계', unlockHours: 0 },
  { id: 'note', label: '할 일 메모', unlockHours: 0 },
  { id: 'phone', label: '뒤집어 둔 휴대폰', unlockHours: 0 },
  { id: 'frame', label: '풍경 액자', unlockHours: 1 },
  { id: 'lights', label: '줄전구', unlockHours: 3 },
  { id: 'candle', label: '캔들', unlockHours: 6 },
  { id: 'cat', label: '낮잠 자는 고양이', unlockHours: 10 },
  { id: 'globe', label: '지구본', unlockHours: 20 },
  { id: 'radio', label: '라디오', unlockHours: 30 },
]

export function isUnlocked(item: DecorInfo, totalSeconds: number): boolean {
  return totalSeconds >= item.unlockHours * 3600
}

export function unlockedDecor(totalSeconds: number): DecorId[] {
  return DECOR_ITEMS.filter((item) => isUnlocked(item, totalSeconds)).map((item) => item.id)
}

/** 공부 시간이 늘어서 새로 열린 소품 */
export function newlyUnlocked(beforeSeconds: number, afterSeconds: number): DecorInfo[] {
  return DECOR_ITEMS.filter((item) => !isUnlocked(item, beforeSeconds) && isUnlocked(item, afterSeconds))
}

/** 다음에 열릴 소품과 남은 시간(초) */
export function nextUnlock(totalSeconds: number): { item: DecorInfo; remainingSeconds: number } | null {
  const item = DECOR_ITEMS.find((candidate) => !isUnlocked(candidate, totalSeconds))
  return item ? { item, remainingSeconds: item.unlockHours * 3600 - totalSeconds } : null
}

export function timeOfDayAt(date: Date): TimeOfDay {
  const hour = date.getHours() + date.getMinutes() / 60
  if (hour >= 5 && hour < 7) return 'dawn'
  if (hour >= 7 && hour < 11) return 'morning'
  if (hour >= 11 && hour < 16.5) return 'day'
  if (hour >= 16.5 && hour < 19) return 'sunset'
  return 'night'
}

export function resolveTime(setting: TimeSetting, now: Date): TimeOfDay {
  return setting === 'auto' ? timeOfDayAt(now) : setting
}

export function resolveWeather(setting: WeatherSetting, rainSoundOn: boolean): Weather {
  if (setting === 'sound') return rainSoundOn ? 'rain' : 'clear'
  return setting
}

/** 예전에 저장한 설정에 새 항목이 빠져 있어도 쓸 수 있게 기본값과 합친다. */
export function normalizeRoom(stored: Partial<RoomSettings> | null | undefined): RoomSettings {
  const merged = { ...DEFAULT_ROOM, ...(stored ?? {}) }
  const known = new Set(DECOR_ITEMS.map((item) => item.id))
  return { ...merged, decor: (merged.decor ?? []).filter((id) => known.has(id)) }
}

export function hasVideo(character: StudyCharacter): boolean {
  return Boolean(character.studyLoop.webm || character.studyLoop.mp4)
}

/** 방 장면으로 보여 줄 수 있으면 방을, 아니면 만들어 둔 영상을 보여 준다. */
export function usesRoom(character: StudyCharacter, room: RoomSettings): boolean {
  if (!character.look) return false
  return !(room.preferVideo && hasVideo(character))
}
