import { useState } from 'react'

import type { RoomLook } from '../../lib/buddy'
import { loadJSON } from '../../lib/storage'
import { normalizeRoom, resolveTime, unlockedDecor, type RoomSettings } from '../../lib/room'
import { listSessions, totalSeconds } from '../../lib/sessions'
import LiveRoom from './LiveRoom'

/** 캐릭터 목록에서 보여 주는 움직이지 않는 방 그림. 내가 꾸민 방 그대로 보여 준다. */
export default function RoomThumb({ look, name }: { look: RoomLook; name: string }) {
  const room = normalizeRoom(loadJSON<Partial<RoomSettings> | null>('room', null))
  const unlocked = unlockedDecor(totalSeconds(listSessions()))
  const [time] = useState(() => resolveTime(room.time, new Date()))
  return (
    <LiveRoom
      look={look}
      mode="idle"
      time={time}
      weather={room.weather === 'snow' || room.weather === 'rain' ? room.weather : 'clear'}
      wallpaper={room.wallpaper}
      desk={room.desk}
      lampOn={room.lampOn}
      decor={room.decor.filter((id) => unlocked.includes(id))}
      progress={0.35}
      label={`${name}의 공부방`}
      still
    />
  )
}
