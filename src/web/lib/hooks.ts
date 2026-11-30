import { useCallback, useEffect, useRef, useState } from 'react'
import { errorMessage } from './api'

/** Loads data when the dependencies change; `reload()` fetches again. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const latest = useRef(0)

  const reload = useCallback(async () => {
    const run = ++latest.current
    setLoading(true)
    try {
      const value = await load()
      if (run === latest.current) {
        setData(value)
        setError(null)
      }
    } catch (err) {
      if (run === latest.current) setError(errorMessage(err))
    } finally {
      if (run === latest.current) setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  useEffect(() => {
    void reload()
  }, [reload])

  return { data, error, loading, reload, setData }
}

/** Runs an async action with a busy flag (for buttons). */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const run = useCallback(async <T,>(action: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true)
    try {
      return await action()
    } finally {
      setBusy(false)
    }
  }, [])
  return { busy, run }
}

/** Keyboard shortcut on the whole page, e.g. useHotkey('F2', focusSearch) */
export function useHotkey(key: string, handler: (event: KeyboardEvent) => void, enabled = true) {
  const ref = useRef(handler)
  ref.current = handler
  useEffect(() => {
    if (!enabled) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === key) {
        event.preventDefault()
        ref.current(event)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [key, enabled])
}
