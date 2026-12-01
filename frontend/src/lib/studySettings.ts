import { DEFAULT_CONFIG, type TimerConfig } from './timer'

export interface StudySettings {
  timer: TimerConfig
  /** 구간이 바뀔 때 울리는 알림음 크기 (0이면 끔) */
  chimeVolume: number
  /** 다른 탭을 보고 있을 때 브라우저 알림 보내기 */
  notify: boolean
  /** 하루 목표 공부 시간(분) */
  dailyGoalMinutes: number
}

export const DEFAULT_SETTINGS: StudySettings = {
  timer: DEFAULT_CONFIG,
  chimeVolume: 0.6,
  notify: false,
  dailyGoalMinutes: 120,
}
