import { productImageUrl } from '../lib/api'
import { cx } from './ui'

const COLORS = ['bg-emerald-100 text-emerald-700', 'bg-sky-100 text-sky-700', 'bg-amber-100 text-amber-700', 'bg-rose-100 text-rose-700', 'bg-violet-100 text-violet-700', 'bg-teal-100 text-teal-700']

/** Product photo, or the first letter on a colour picked from the name */
export function ProductImage({ id, name, version, className }: { id: string; name: string; version: number | null; className?: string }) {
  if (version !== null) {
    return <img src={productImageUrl(id, version)} alt={name} loading="lazy" className={cx('object-cover', className)} />
  }
  const color = COLORS[[...name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % COLORS.length]
  return (
    <div className={cx('grid place-items-center font-semibold select-none', color, className)} aria-hidden>
      {[...name.trim()][0] ?? '?'}
    </div>
  )
}
