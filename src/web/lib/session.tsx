import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Settings, UserInfo } from '../../shared/types'
import { api, call } from './api'

type AuthState = { status: 'loading' } | { status: 'ready'; needsSetup: boolean; user: UserInfo | null; recoveryReady: boolean }

interface Session {
  auth: AuthState
  user: UserInfo | null
  refreshAuth: () => Promise<void>
  logout: () => Promise<void>
  /** shop settings, loaded after login */
  settings: Settings | null
  setSettings: (settings: Settings) => void
  reloadSettings: () => Promise<void>
}

const SessionContext = createContext<Session | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<AuthState>({ status: 'loading' })
  const [settings, setSettings] = useState<Settings | null>(null)

  const refreshAuth = useCallback(async () => {
    try {
      const state = await call(api.auth.state.get())
      setAuth({ status: 'ready', needsSetup: state.needsSetup, user: state.user, recoveryReady: state.recoveryReady })
    } catch {
      setAuth({ status: 'ready', needsSetup: false, user: null, recoveryReady: false })
    }
  }, [])

  const reloadSettings = useCallback(async () => {
    setSettings(await call(api.settings.get()))
  }, [])

  const logout = useCallback(async () => {
    await call(api.auth.logout.post()).catch(() => {})
    setSettings(null)
    setAuth({ status: 'ready', needsSetup: false, user: null, recoveryReady: false })
  }, [])

  useEffect(() => {
    void refreshAuth()
    // any request that gets 401 (session expired) brings the login screen back
    const onExpired = () => setAuth((state) => (state.status === 'ready' ? { ...state, user: null } : state))
    window.addEventListener('auth:expired', onExpired)
    return () => window.removeEventListener('auth:expired', onExpired)
  }, [refreshAuth])

  const user = auth.status === 'ready' ? auth.user : null
  useEffect(() => {
    if (user) reloadSettings().catch(() => {})
  }, [user, reloadSettings])

  return (
    <SessionContext.Provider value={{ auth, user, refreshAuth, logout, settings, setSettings, reloadSettings }}>{children}</SessionContext.Provider>
  )
}

export function useSession() {
  const session = useContext(SessionContext)
  if (!session) throw new Error('useSession outside SessionProvider')
  return session
}
