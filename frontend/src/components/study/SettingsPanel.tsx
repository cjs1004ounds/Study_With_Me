import type { StudySettings } from '../../lib/studySettings'
import { PRESETS, type TimerConfig } from '../../lib/timer'

interface Props {
  settings: StudySettings
  onChange: (settings: StudySettings) => void
}

const PRESET_OPTIONS = [
  { id: 'classic', label: '25분 / 5분', hint: '기본 포모도로' },
  { id: 'deep', label: '50분 / 10분', hint: '긴 호흡으로 몰입' },
  { id: 'light', label: '15분 / 3분', hint: '가볍게 시작할 때' },
] as const

function matchPreset(timer: TimerConfig): string {
  const found = PRESET_OPTIONS.find(({ id }) => {
    const preset = PRESETS[id]
    return (
      preset.focusMinutes === timer.focusMinutes &&
      preset.shortBreakMinutes === timer.shortBreakMinutes &&
      preset.longBreakMinutes === timer.longBreakMinutes
    )
  })
  return found?.id ?? 'custom'
}

function clampMinutes(value: number, max: number): number {
  if (!Number.isFinite(value)) return 1
  return Math.min(max, Math.max(1, Math.round(value)))
}

export default function SettingsPanel({ settings, onChange }: Props) {
  const { timer } = settings
  const presetId = matchPreset(timer)
  const setTimer = (patch: Partial<TimerConfig>) => onChange({ ...settings, timer: { ...timer, ...patch } })

  const requestNotify = async (enabled: boolean) => {
    if (!enabled) {
      onChange({ ...settings, notify: false })
      return
    }
    if (!('Notification' in window)) return
    const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission()
    onChange({ ...settings, notify: permission === 'granted' })
  }

  return (
    <div className="settings-panel">
      <section className="settings-section">
        <h3>타이머</h3>
        <div className="option-list" role="radiogroup" aria-label="타이머 방식">
          {PRESET_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={presetId === option.id}
              className={`option ${presetId === option.id ? 'is-active' : ''}`}
              onClick={() => setTimer(PRESETS[option.id])}
            >
              <strong>{option.label}</strong>
              <span>{option.hint}</span>
            </button>
          ))}
        </div>

        <div className="number-fields">
          <label>
            <span>집중</span>
            <input
              type="number"
              min={1}
              max={180}
              value={timer.focusMinutes}
              onChange={(event) => setTimer({ focusMinutes: clampMinutes(Number(event.target.value), 180) })}
            />
            <em>분</em>
          </label>
          <label>
            <span>휴식</span>
            <input
              type="number"
              min={1}
              max={60}
              value={timer.shortBreakMinutes}
              onChange={(event) => setTimer({ shortBreakMinutes: clampMinutes(Number(event.target.value), 60) })}
            />
            <em>분</em>
          </label>
          <label>
            <span>긴 휴식</span>
            <input
              type="number"
              min={1}
              max={90}
              value={timer.longBreakMinutes}
              onChange={(event) => setTimer({ longBreakMinutes: clampMinutes(Number(event.target.value), 90) })}
            />
            <em>분</em>
          </label>
        </div>

        <label className="select-field">
          <span>긴 휴식 간격</span>
          <select
            value={timer.longBreakEvery}
            onChange={(event) => setTimer({ longBreakEvery: Number(event.target.value) })}
          >
            <option value={0}>사용 안 함</option>
            {[2, 3, 4, 5, 6].map((count) => (
              <option key={count} value={count}>
                집중 {count}번마다
              </option>
            ))}
          </select>
        </label>

        <label className="toggle-field">
          <input
            type="checkbox"
            checked={timer.autoStartNext}
            onChange={(event) => setTimer({ autoStartNext: event.target.checked })}
          />
          <span>다음 구간 자동으로 시작</span>
        </label>
      </section>

      <section className="settings-section">
        <h3>알림</h3>
        <label className="slider-field">
          <span>구간 전환 알림음</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={settings.chimeVolume}
            onChange={(event) => onChange({ ...settings, chimeVolume: Number(event.target.value) })}
          />
        </label>
        <label className="toggle-field">
          <input
            type="checkbox"
            checked={settings.notify}
            onChange={(event) => void requestNotify(event.target.checked)}
          />
          <span>다른 탭을 보고 있을 때 브라우저 알림 받기</span>
        </label>
      </section>

      <section className="settings-section">
        <h3>하루 목표</h3>
        <label className="select-field">
          <span>목표 공부 시간</span>
          <select
            value={settings.dailyGoalMinutes}
            onChange={(event) => onChange({ ...settings, dailyGoalMinutes: Number(event.target.value) })}
          >
            {[60, 90, 120, 180, 240, 300, 360, 480].map((minutes) => (
              <option key={minutes} value={minutes}>
                {minutes % 60 === 0 ? `${minutes / 60}시간` : `${Math.floor(minutes / 60)}시간 ${minutes % 60}분`}
              </option>
            ))}
          </select>
        </label>
      </section>
    </div>
  )
}
