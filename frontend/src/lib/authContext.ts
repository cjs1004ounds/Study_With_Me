import { createContext } from 'react'

import type { Me } from './api'

export type AuthStatus = 'loading' | 'ready' | 'offline'

export interface AuthValue {
  status: AuthStatus
  me: Me | null
  refresh: () => Promise<void>
  login: (email: string, password: string) => Promise<void>
  signup: (email: string, password: string, displayName: string, code: string | undefined, agree: boolean) => Promise<void>
  logout: () => Promise<void>
  deleteAccount: () => Promise<void>
}

export const AuthContext = createContext<AuthValue | null>(null)

/** 오늘 더 만들 수 있는 캐릭터 수 */
export function remainingCreations(me: Me | null): number {
  if (!me?.usage) return 0
  return Math.max(0, me.usage.daily_character_limit - me.usage.created_today)
}
