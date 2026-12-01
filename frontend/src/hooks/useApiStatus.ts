import { useEffect, useState } from 'react'

import { api } from '../lib/api'

export type ApiStatus = 'checking' | 'online' | 'offline'

/** 백엔드 서버가 켜져 있는지 확인한다. 꺼져 있어도 기본 캐릭터로 공부할 수 있게 하기 위함이다. */
export function useApiStatus(): ApiStatus {
  const [status, setStatus] = useState<ApiStatus>('checking')

  useEffect(() => {
    let cancelled = false
    void api.health().then((ok) => {
      if (!cancelled) setStatus(ok ? 'online' : 'offline')
    })
    return () => {
      cancelled = true
    }
  }, [])

  return status
}
