import { Volume2, VolumeX } from 'lucide-react'

import { SOUNDS, SOUND_PRESETS, type SoundId, type SoundLevels } from '../../lib/sound/engine'

interface Props {
  levels: SoundLevels
  master: number
  muted: boolean
  onLevel: (id: SoundId, value: number) => void
  onLevels: (levels: SoundLevels) => void
  onMaster: (value: number) => void
  onMuted: (muted: boolean) => void
}

function sameLevels(a: SoundLevels, b: SoundLevels): boolean {
  return (Object.keys(a) as SoundId[]).every((id) => Math.abs(a[id] - b[id]) < 0.01)
}

export default function SoundPanel({ levels, master, muted, onLevel, onLevels, onMaster, onMuted }: Props) {
  return (
    <div className="sound-panel">
      <div className="chip-row" role="group" aria-label="소리 조합">
        {SOUND_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className={`chip ${sameLevels(levels, preset.levels) ? 'is-active' : ''}`}
            onClick={() => onLevels(preset.levels)}
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="sound-master">
        <button
          type="button"
          className="icon-button"
          onClick={() => onMuted(!muted)}
          aria-label={muted ? '소리 켜기' : '소리 끄기'}
        >
          {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>
        <label className="slider-field">
          <span>전체 볼륨</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={master}
            onChange={(event) => onMaster(Number(event.target.value))}
          />
        </label>
      </div>

      <ul className="sound-list">
        {SOUNDS.map((sound) => (
          <li key={sound.id} className={levels[sound.id] > 0 ? 'is-on' : ''}>
            <label className="slider-field">
              <span className="sound-name">{sound.label}</span>
              <span className="sound-description">{sound.description}</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={levels[sound.id]}
                onChange={(event) => onLevel(sound.id, Number(event.target.value))}
                aria-label={`${sound.label} 볼륨`}
              />
            </label>
          </li>
        ))}
      </ul>
    </div>
  )
}
