import { useMemo } from 'react'

import { DEFAULT_ROOM, normalizeRoom, unlockedDecor, type RoomSettings } from '../lib/room'
import { usePersistentState } from './usePersistentState'

/** 방 꾸미기 설정. 아직 열리지 않은 소품은 켜 둬도 보이지 않는다. */
export function useRoom(totalSeconds: number) {
  const [room, setRoom] = usePersistentState<RoomSettings>('room', DEFAULT_ROOM, normalizeRoom)
  const unlocked = useMemo(() => unlockedDecor(totalSeconds), [totalSeconds])
  const visibleDecor = useMemo(() => room.decor.filter((id) => unlocked.includes(id)), [room.decor, unlocked])

  const update = (changes: Partial<RoomSettings>) => setRoom((prev) => ({ ...prev, ...changes }))

  return { room, update, unlocked, visibleDecor }
}
