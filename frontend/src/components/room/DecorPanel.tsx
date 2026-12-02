import { Lock } from 'lucide-react'

import { formatDuration } from '../../lib/timer'
import {
  DECOR_ITEMS,
  DESKS,
  TIME_OPTIONS,
  WALLPAPERS,
  WEATHER_OPTIONS,
  isUnlocked,
  nextUnlock,
  type DecorId,
  type RoomSettings,
} from '../../lib/room'

interface Props {
  room: RoomSettings
  totalSeconds: number
  canUseRoom: boolean
  canUseVideo: boolean
  onChange: (changes: Partial<RoomSettings>) => void
}

export default function DecorPanel({ room, totalSeconds, canUseRoom, canUseVideo, onChange }: Props) {
  const next = nextUnlock(totalSeconds)
  const toggleDecor = (id: DecorId) =>
    onChange({ decor: room.decor.includes(id) ? room.decor.filter((item) => item !== id) : [...room.decor, id] })

  if (!canUseRoom) {
    return (
      <div className="settings-panel">
        <p className="decor-empty">
          이 캐릭터는 만든 영상으로만 볼 수 있어요. 배경을 지운 캐릭터 이미지가 있어야 방을 꾸밀 수 있어요.
        </p>
      </div>
    )
  }

  return (
    <div className="settings-panel decor-panel">
      {next && (
        <div className="decor-next">
          <div className="decor-next-text">
            <span>다음 소품</span>
            <strong>{next.item.label}</strong>
            <em>{formatDuration(next.remainingSeconds * 1000)} 더 공부하면 생겨요</em>
          </div>
          <div className="decor-next-bar">
            <span style={{ transform: `scaleX(${Math.min(1, totalSeconds / (next.item.unlockHours * 3600))})` }} />
          </div>
        </div>
      )}

      <section className="settings-section">
        <h3>소품</h3>
        <ul className="decor-grid">
          {DECOR_ITEMS.map((item) => {
            const open = isUnlocked(item, totalSeconds)
            const on = room.decor.includes(item.id)
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className={`decor-item ${on && open ? 'is-on' : ''} ${open ? '' : 'is-locked'}`}
                  onClick={() => open && toggleDecor(item.id)}
                  aria-pressed={open ? on : undefined}
                  disabled={!open}
                >
                  <span className="decor-item-name">{item.label}</span>
                  <span className="decor-item-state">
                    {open ? (
                      on ? '놓여 있음' : '치워 둠'
                    ) : (
                      <>
                        <Lock size={12} aria-hidden="true" /> 누적 {item.unlockHours}시간
                      </>
                    )}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </section>

      <section className="settings-section">
        <h3>창밖</h3>
        <div className="chip-row" role="radiogroup" aria-label="시간대">
          {TIME_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={room.time === option.id}
              className={`chip ${room.time === option.id ? 'is-active' : ''}`}
              onClick={() => onChange({ time: option.id })}
            >
              {option.label}
            </button>
          ))}
        </div>
        <div className="chip-row" role="radiogroup" aria-label="날씨">
          {WEATHER_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={room.weather === option.id}
              className={`chip ${room.weather === option.id ? 'is-active' : ''}`}
              onClick={() => onChange({ weather: option.id })}
            >
              {option.label}
            </button>
          ))}
        </div>
      </section>

      <section className="settings-section">
        <h3>벽지</h3>
        <div className="swatch-row" role="radiogroup" aria-label="벽지">
          {WALLPAPERS.map((paper) => (
            <button
              key={paper.id}
              type="button"
              role="radio"
              aria-checked={room.wallpaper === paper.id}
              className={`swatch ${room.wallpaper === paper.id ? 'is-active' : ''}`}
              onClick={() => onChange({ wallpaper: paper.id })}
              title={paper.label}
            >
              <span style={{ background: `linear-gradient(${paper.top}, ${paper.bottom})` }} />
              <em>{paper.label}</em>
            </button>
          ))}
        </div>
        <h3>책상</h3>
        <div className="swatch-row" role="radiogroup" aria-label="책상">
          {DESKS.map((desk) => (
            <button
              key={desk.id}
              type="button"
              role="radio"
              aria-checked={room.desk === desk.id}
              className={`swatch ${room.desk === desk.id ? 'is-active' : ''}`}
              onClick={() => onChange({ desk: desk.id })}
              title={desk.label}
            >
              <span style={{ background: `linear-gradient(${desk.edge}, ${desk.top} 45%, ${desk.front})` }} />
              <em>{desk.label}</em>
            </button>
          ))}
        </div>
      </section>

      <section className="settings-section">
        <label className="toggle-field">
          <input type="checkbox" checked={room.lampOn} onChange={(event) => onChange({ lampOn: event.target.checked })} />
          <span>스탠드 켜기 (스탠드를 눌러도 돼요)</span>
        </label>
        {canUseVideo && (
          <label className="toggle-field">
            <input
              type="checkbox"
              checked={room.preferVideo}
              onChange={(event) => onChange({ preferVideo: event.target.checked })}
            />
            <span>꾸민 방 대신 만든 영상으로 보기</span>
          </label>
        )}
      </section>
    </div>
  )
}
