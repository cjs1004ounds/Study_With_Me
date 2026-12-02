import type { BuddyMode } from '../../lib/buddy'
import type { StudyCharacter } from '../../lib/characters'
import { usesRoom, type DecorId, type RoomSettings, type TimeOfDay, type Weather } from '../../lib/room'
import SceneVideo from '../study/SceneVideo'
import LiveRoom from './LiveRoom'

interface Props {
  character: StudyCharacter
  mode: BuddyMode
  room: RoomSettings
  time: TimeOfDay
  weather: Weather
  decor: DecorId[]
  progress: number
  note?: string
  label: string
  compact?: boolean
  onToggleLamp?: () => void
}

export default function StudyScene({ character, mode, room, time, weather, decor, progress, note, label, compact, onToggleLamp }: Props) {
  if (!usesRoom(character, room) || !character.look) {
    return (
      <SceneVideo
        src={mode === 'break' ? character.breakLoop : character.studyLoop}
        poster={character.poster}
        label={label}
      />
    )
  }
  return (
    <div className="scene scene-room">
      <LiveRoom
        look={character.look}
        mode={mode}
        time={time}
        weather={weather}
        wallpaper={room.wallpaper}
        desk={room.desk}
        lampOn={room.lampOn}
        decor={decor}
        progress={progress}
        note={note}
        label={label}
        compact={compact}
        onToggleLamp={onToggleLamp}
      />
    </div>
  )
}
