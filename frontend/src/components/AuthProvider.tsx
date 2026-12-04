import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'

import { api, type Me } from '../lib/api'
import { AuthContext, type AuthStatus, type AuthValue } from '../lib/authContext'

const claimedKey = (userId: string) => `swm.claimed.${userId}`

/**
 * 로그인 상태를 앱 전체에 알려 준다.
 * 카카오, 네이버로 로그인하고 돌아오면 이 브라우저에 쌓인 공부 기록을 계정으로 한 번 옮긴다.
 */
export default function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [me, setMe] = useState<Me | null>(null)

  const refresh = useCallback(async () => {
    try {
      let next = await api.me()
      const user = next.user
      if (user) {
        let claimed = false
        try {
          claimed = window.localStorage.getItem(claimedKey(user.id)) === '1'
        } catch {
          claimed = true
        }
        if (!claimed) {
          next = await api.claim()
          try {
            window.localStorage.setItem(claimedKey(user.id), '1')
          } catch {
            // 저장하지 못해도 다음에 다시 옮기면 된다. (서버가 중복을 걸러 준다)
          }
        }
      }
      setMe(next)
      setStatus('ready')
    } catch {
      setMe(null)
      setStatus('offline')
    }
  }, [])

  useEffect(() => {
    // 처음 한 번 로그인 상태를 불러온다.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh()
  }, [refresh])

  const value = useMemo<AuthValue>(
    () => ({
      status,
      me,
      refresh,
      login: async (email, password) => {
        setMe(await api.login({ email, password }))
      },
      signup: async (email, password, displayName, code, agree) => {
        setMe(await api.signup({ email, password, display_name: displayName, code, agree_terms: agree }))
      },
      logout: async () => {
        await api.logout()
        await refresh()
      },
      deleteAccount: async () => {
        await api.deleteAccount()
        await refresh()
      },
    }),
    [status, me, refresh],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
