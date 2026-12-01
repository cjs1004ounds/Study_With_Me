import { useCallback, useEffect, useRef, useState } from 'react'

import { SoundEngine, type SoundId, type SoundLevels } from '../lib/sound/engine'
import { usePersistentState } from './usePersistentState'

const DEFAULT_LEVELS: SoundLevels = { lofi: 0.45, rain: 0.5, fire: 0, pencil: 0.25, noise: 0 }

export function useSoundEngine() {
  const engineRef = useRef<SoundEngine | null>(null)
  const [levels, setLevels] = usePersistentState<SoundLevels>('sound.levels', DEFAULT_LEVELS)
  const [master, setMaster] = usePersistentState('sound.master', 0.8)
  const [muted, setMuted] = usePersistentState('sound.muted', false)
  const [started, setStarted] = useState(false)

  if (engineRef.current === null) {
    engineRef.current = new SoundEngine()
  }

  useEffect(() => {
    engineRef.current?.setLevels(levels)
  }, [levels])

  useEffect(() => {
    engineRef.current?.setMaster(master)
  }, [master])

  useEffect(() => {
    engineRef.current?.setMuted(muted)
  }, [muted])

  useEffect(() => {
    const engine = engineRef.current
    return () => {
      void engine?.close()
      engineRef.current = null
    }
  }, [])

  /** 사용자 동작(클릭, 키 입력) 안에서 호출해야 소리가 난다. */
  const ensureStarted = useCallback(async () => {
    const engine = engineRef.current
    if (!engine) return
    await engine.start()
    engine.setLevels(levels)
    engine.setMaster(master)
    engine.setMuted(muted)
    setStarted(true)
  }, [levels, master, muted])

  const setLevel = useCallback(
    (id: SoundId, value: number) => setLevels((prev) => ({ ...prev, [id]: value })),
    [setLevels],
  )

  const chime = useCallback((kind: 'focus' | 'break', volume: number) => {
    engineRef.current?.chime(kind, volume)
  }, [])

  return { levels, setLevels, setLevel, master, setMaster, muted, setMuted, started, ensureStarted, chime }
}
