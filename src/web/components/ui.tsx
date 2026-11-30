// Small building blocks so every screen looks the same.
import { forwardRef, useEffect, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react'
import { LoaderCircle } from 'lucide-react'
import { bahtInput, toSatang } from '../../shared/money'

const cx = (...classes: (string | false | null | undefined)[]) => classes.filter(Boolean).join(' ')
export { cx }

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'outline'
const variants: Record<Variant, string> = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700 shadow-sm disabled:bg-slate-300',
  secondary: 'bg-slate-800 text-white hover:bg-slate-900 disabled:bg-slate-300',
  danger: 'bg-rose-600 text-white hover:bg-rose-700 disabled:bg-slate-300',
  ghost: 'text-slate-600 hover:bg-slate-100 disabled:text-slate-300',
  outline: 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:text-slate-300',
}
const sizes = { sm: 'h-8 px-3 text-sm gap-1.5', md: 'h-10 px-4 gap-2', lg: 'h-12 px-5 text-lg gap-2' }

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: keyof typeof sizes
  busy?: boolean
  icon?: ReactNode
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', busy, icon, className, children, disabled, type = 'button', ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || busy}
      className={cx('inline-flex shrink-0 items-center justify-center rounded-xl font-medium transition-colors disabled:cursor-not-allowed', variants[variant], sizes[size], className)}
      {...props}
    >
      {busy ? <LoaderCircle className="size-4 animate-spin" /> : icon}
      {children}
    </button>
  )
})

/** inputs are full width unless the caller gives a width (w-40, w-48, ...) */
const sized = (base: string, className?: string) => (className && /(^|\s)w-/.test(className) ? base.replace('w-full ', '') : base)

export const inputClass =
  'h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-slate-800 placeholder:text-slate-400 outline-none transition focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15 disabled:bg-slate-100'

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...props }, ref) {
  return <input ref={ref} className={cx(sized(inputClass, className), className)} {...props} />
})

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cx(sized(inputClass, className), 'pr-8', className)} {...props}>
      {children}
    </select>
  )
}

/** Text box for baht amounts; gives the value in satang (or null when empty). */
export const MoneyInput = forwardRef<
  HTMLInputElement,
  { value: number | null; onValue: (satang: number | null) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>
>(function MoneyInput({ value, onValue, className, ...props }, ref) {
  const [text, setText] = useState(value === null ? '' : bahtInput(value))
  useEffect(() => {
    const current = text.trim() === '' ? null : toSatang(text)
    if (current !== value) setText(value === null ? '' : bahtInput(value))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  return (
    <input
      ref={ref}
      inputMode="decimal"
      autoComplete="off"
      className={cx(sized(inputClass, className), 'tabular text-right', className)}
      value={text}
      onChange={(e) => {
        const next = e.target.value.replace(/[^\d.,]/g, '')
        setText(next)
        const satang = next.trim() === '' ? null : toSatang(next)
        onValue(satang === null || Number.isNaN(satang) ? null : satang)
      }}
      {...props}
    />
  )
})

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="mb-1 block text-sm font-medium text-slate-600">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  )
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx('rounded-2xl border border-slate-200 bg-white shadow-sm', className)}>{children}</div>
}

const badgeTones = {
  slate: 'bg-slate-100 text-slate-700',
  green: 'bg-emerald-100 text-emerald-800',
  amber: 'bg-amber-100 text-amber-800',
  red: 'bg-rose-100 text-rose-700',
  blue: 'bg-sky-100 text-sky-800',
  violet: 'bg-violet-100 text-violet-800',
}

export function Badge({ tone = 'slate', children, className }: { tone?: keyof typeof badgeTones; children: ReactNode; className?: string }) {
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap', badgeTones[tone], className)}>{children}</span>
}

export function Spinner({ className }: { className?: string }) {
  return <LoaderCircle className={cx('size-6 animate-spin text-brand-600', className)} />
}

export function Loading({ text = 'กำลังโหลด...' }: { text?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 p-10 text-slate-500">
      <Spinner />
      {text}
    </div>
  )
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="m-4 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-rose-700">
      <p>{message}</p>
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
          ลองใหม่
        </Button>
      )}
    </div>
  )
}

export function Segmented<T extends string>({ value, options, onChange, className }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={cx('inline-flex rounded-xl bg-slate-200/70 p-1', className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={cx(
            'rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition',
            option.value === value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center gap-3">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cx('relative h-6 w-11 shrink-0 rounded-full transition', checked ? 'bg-brand-600' : 'bg-slate-300')}
      >
        <span className={cx('absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition', checked && 'translate-x-5')} />
      </button>
      <span className="text-sm text-slate-700">{label}</span>
    </label>
  )
}
