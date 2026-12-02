import { useCallback, useEffect, useState } from 'react'

import { appendTalk, loadTalk, saveTalk, type TalkEntry } from '../lib/talk'

export interface TalkMessage {
  id: number
  text: string
}

/** 캐릭터가 하는 말을 대화창에 띄우고 대화 기록에 남긴다. */
export function useTalk(characterId: string) {
  const [entries, setEntries] = useState<TalkEntry[]>(() => loadTalk(characterId))
  const [message, setMessage] = useState<TalkMessage | null>(null)

  useEffect(() => {
    saveTalk(characterId, entries)
  }, [characterId, entries])

  /** 캐릭터가 말한다. quiet이면 대화창은 띄우지 않고 기록에만 남긴다. */
  const say = useCallback((text: string, quiet = false) => {
    const now = new Date()
    setEntries((prev) => appendTalk(prev, 'buddy', text, now))
    if (!quiet) setMessage({ id: now.getTime(), text })
  }, [])

  /** 내가 한 말을 기록에 남긴다. */
  const addMine = useCallback((text: string) => {
    setEntries((prev) => appendTalk(prev, 'me', text, new Date()))
  }, [])

  const clear = useCallback(() => {
    setEntries([])
    setMessage(null)
  }, [])

  return { entries, message, say, addMine, clear }
}
