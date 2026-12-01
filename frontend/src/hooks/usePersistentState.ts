import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'

import { loadJSON, saveJSON } from '../lib/storage'

/** useState와 같지만 값이 바뀔 때마다 브라우저에 저장한다. */
export function usePersistentState<T>(key: string, fallback: T): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => {
    const stored = loadJSON<T>(key, fallback)
    // 새 설정 항목이 추가돼도 기존 저장값과 자연스럽게 합쳐지도록 한다.
    if (isPlainObject(fallback) && isPlainObject(stored)) {
      return { ...fallback, ...stored }
    }
    return stored
  })

  useEffect(() => {
    saveJSON(key, value)
  }, [key, value])

  return [value, setValue]
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
