import { useContext } from 'react'

import { AuthContext, type AuthValue } from '../lib/authContext'

export { remainingCreations } from '../lib/authContext'

export function useAuth(): AuthValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('AuthProvider 안에서만 쓸 수 있어요.')
  return value
}
