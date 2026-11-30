import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { CircleAlert, CircleCheck } from 'lucide-react'
import { errorMessage } from '../lib/api'
import { cx } from './ui'

type ToastItem = { id: number; kind: 'success' | 'error'; text: string }
type Toaster = { success: (text: string) => void; error: (errOrText: unknown) => void }

const ToastContext = createContext<Toaster | null>(null)
let nextId = 1

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const push = useCallback((kind: ToastItem['kind'], text: string) => {
    const id = nextId++
    setItems((list) => [...list.slice(-3), { id, kind, text }])
    setTimeout(() => setItems((list) => list.filter((item) => item.id !== id)), kind === 'error' ? 5000 : 2800)
  }, [])
  const [toaster] = useState<Toaster>(() => ({
    success: (text) => push('success', text),
    error: (err) => push('error', typeof err === 'string' ? err : errorMessage(err)),
  }))

  return (
    <ToastContext.Provider value={toaster}>
      {children}
      <div className="pointer-events-none fixed right-4 bottom-4 z-[60] flex w-[min(92vw,380px)] flex-col gap-2 print:hidden" aria-live="polite">
        {items.map((item) => (
          <div
            key={item.id}
            className={cx(
              'flex items-start gap-2.5 rounded-xl px-4 py-3 text-sm font-medium shadow-lg ring-1',
              item.kind === 'success' ? 'bg-emerald-600 text-white ring-emerald-700' : 'bg-white text-rose-700 ring-rose-200',
            )}
          >
            {item.kind === 'success' ? <CircleCheck className="mt-0.5 size-4 shrink-0" /> : <CircleAlert className="mt-0.5 size-4 shrink-0" />}
            <span>{item.text}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const toaster = useContext(ToastContext)
  if (!toaster) throw new Error('useToast outside ToastProvider')
  return toaster
}
