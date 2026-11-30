import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { Camera, Minus, PackageSearch, Plus, ScanBarcode, Search, ShoppingBasket, Trash2, X } from 'lucide-react'
import { ProductImage } from '../components/ProductImage'
import { ScanModal } from '../components/ScanModal'
import { useToast } from '../components/Toast'
import { Button, ErrorBox, Loading, MoneyInput, cx, inputClass } from '../components/ui'
import { api, call } from '../lib/api'
import { beep } from '../lib/device'
import { useHotkey, useLoad } from '../lib/hooks'
import { useSession } from '../lib/session'
import { baht } from '../../shared/money'
import type { PaymentInput } from '../../shared/payment'
import type { Product } from '../../shared/types'
import { PaymentModal } from './PaymentModal'

interface CartLine {
  product: Product
  qty: number
}

const isTyping = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))
const hasMouse = () => window.matchMedia('(pointer: fine)').matches

export default function Pos() {
  const { settings, user } = useSession()
  // staff give discounts only when the owner allows it (the server checks this too)
  const canDiscount = user?.role === 'owner' || Boolean(settings?.pos.staffDiscount)
  const toast = useToast()
  const navigate = useNavigate()
  const catalog = useLoad(async () => {
    const [products, categories] = await Promise.all([call(api.products.get({ query: {} })), call(api.categories.get())])
    return { products, categories }
  }, [])
  const products = catalog.data?.products ?? []

  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const [cart, setCart] = useState<CartLine[]>([])
  // the latest cart, so two quick taps or scans never work from an old copy
  const cartRef = useRef<CartLine[]>([])
  const updateCart = useCallback((lines: CartLine[]) => {
    cartRef.current = lines
    setCart(lines)
  }, [])
  const [discount, setDiscount] = useState<number | null>(null)
  const [paying, setPaying] = useState(false)
  const [scanning, setScanning] = useState(false)
  const searchBox = useRef<HTMLInputElement>(null)
  const allowNegative = settings?.pos.allowNegativeStock ?? false

  const focusSearch = () => searchBox.current?.focus()

  const setQty = useCallback(
    (product: Product, qty: number) => {
      const lines = cartRef.current
      if (qty < 1) return updateCart(lines.filter((line) => line.product.id !== product.id))
      if (!allowNegative && qty > product.stock) {
        beep('error')
        toast.error(`"${product.name}" เหลือในสต็อก ${product.stock} ${product.unit}`)
        return
      }
      updateCart(lines.some((l) => l.product.id === product.id) ? lines.map((l) => (l.product.id === product.id ? { ...l, qty } : l)) : [...lines, { product, qty }])
    },
    [allowNegative, toast, updateCart],
  )

  const addProduct = useCallback(
    (product: Product) => {
      const inCart = cartRef.current.find((line) => line.product.id === product.id)?.qty ?? 0
      if (allowNegative || inCart + 1 <= product.stock) beep('ok')
      setQty(product, inCart + 1)
    },
    [allowNegative, setQty],
  )

  /** A code from the scanner, the camera or the search box */
  const addByCode = useCallback(
    async (raw: string) => {
      const code = raw.trim()
      if (!code) return false
      let product = products.find((p) => p.code === code) ?? null
      if (!product) product = (await call(api.products.lookup.get({ query: { code } })).catch(() => ({ product: null }))).product
      if (product) {
        addProduct(product)
        return true
      }
      beep('error')
      toast.error(`ไม่พบสินค้ารหัส ${code}`)
      return false
    },
    [products, addProduct, toast],
  )

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase()
    return products.filter(
      (p) => (category === 'all' || p.categoryId === category) && (!term || p.name.toLowerCase().includes(term) || p.code?.toLowerCase().includes(term)),
    )
  }, [products, query, category])

  const submitSearch = async () => {
    const text = query.trim()
    if (!text) return
    const exact = products.find((p) => p.code === text)
    if (exact) addProduct(exact)
    else if (visible.length === 1) addProduct(visible[0])
    else if (visible.length > 1) return // several matches: pick one from the list
    else if (!(await addByCode(text))) return
    setQuery('')
  }

  // A USB / Bluetooth barcode scanner "types" very fast and ends with Enter.
  // This catches it even when the cursor is not in the search box.
  useEffect(() => {
    let buffer = ''
    let lastKey = 0
    const onKey = (event: KeyboardEvent) => {
      if (paying || scanning || isTyping(event.target) || event.ctrlKey || event.altKey || event.metaKey) return
      const now = performance.now()
      if (now - lastKey > 80) buffer = ''
      lastKey = now
      if (event.key === 'Enter') {
        if (buffer.length >= 3) {
          event.preventDefault()
          void addByCode(buffer)
        }
        buffer = ''
      } else if (event.key.length === 1) buffer += event.key
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [paying, scanning, addByCode])

  const subtotal = cart.reduce((sum, line) => sum + line.product.price * line.qty, 0)
  const discountValue = canDiscount ? Math.min(discount ?? 0, subtotal) : 0
  const total = subtotal - discountValue
  const pieces = cart.reduce((sum, line) => sum + line.qty, 0)

  useHotkey('F2', focusSearch)
  useHotkey('F4', () => setScanning(true), !paying)
  useHotkey('F9', () => cart.length > 0 && setPaying(true), !paying && !scanning)

  const pay = async (payment: PaymentInput) => {
    const sale = await call(
      api.sales.post({ items: cart.map((line) => ({ productId: line.product.id, qty: line.qty })), discount: discountValue, ...payment }),
    )
    setPaying(false)
    updateCart([])
    setDiscount(null)
    void catalog.reload()
    navigate(`/bills/${sale.id}?new=1`)
  }

  if (catalog.loading && !catalog.data) return <Loading />
  if (catalog.error && !catalog.data) return <ErrorBox message={catalog.error} onRetry={catalog.reload} />

  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-1 xl:grid-cols-[minmax(0,1fr)_440px]">
      {/* ------------------------------------------------ products */}
      <section className="flex min-h-0 min-w-0 flex-col p-3 lg:p-4">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-slate-400" />
            <input
              ref={searchBox}
              autoFocus={hasMouse()}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  void submitSearch()
                }
                if (e.key === 'Escape') setQuery('')
              }}
              placeholder="ยิงบาร์โค้ด / พิมพ์รหัส หรือชื่อสินค้า แล้วกด Enter"
              className={cx(inputClass, 'h-12 pr-10 pl-11 text-base')}
            />
            {query && (
              <button onClick={() => setQuery('')} className="absolute top-1/2 right-3 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100" aria-label="ล้าง">
                <X className="size-4" />
              </button>
            )}
          </div>
          <Button variant="outline" size="lg" icon={<Camera className="size-5" />} onClick={() => setScanning(true)} title="สแกนด้วยกล้อง (F4)">
            <span className="hidden sm:inline">สแกน</span>
          </Button>
        </div>

        <div className="scrollbar-thin mt-3 flex gap-2 overflow-x-auto pb-1">
          {[{ id: 'all', name: 'ทั้งหมด' }, ...(catalog.data?.categories ?? [])].map((c) => (
            <button
              key={c.id}
              onClick={() => setCategory(c.id)}
              className={cx(
                'shrink-0 rounded-full px-4 py-1.5 text-sm font-medium transition',
                category === c.id ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50',
              )}
            >
              {c.name}
            </button>
          ))}
        </div>

        <div className="scrollbar-thin mt-3 min-h-0 flex-1 overflow-y-auto pr-1">
          {visible.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-16 text-slate-400">
              <PackageSearch className="size-10" />
              {products.length === 0 ? 'ยังไม่มีสินค้า เพิ่มได้ที่เมนู "สินค้า/สต็อก"' : 'ไม่พบสินค้าที่ค้นหา'}
            </div>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-3 pb-2">
              {visible.map((p) => {
                const out = !allowNegative && p.stock <= 0
                return (
                  <button
                    key={p.id}
                    onClick={() => {
                      addProduct(p)
                      if (hasMouse()) focusSearch()
                    }}
                    disabled={out}
                    className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <ProductImage id={p.id} name={p.name} version={p.imageVersion} className="aspect-[4/3] w-full text-3xl" />
                    <div className="flex flex-1 flex-col p-2.5">
                      <p className="line-clamp-2 text-sm leading-snug font-medium text-slate-800">{p.name}</p>
                      <div className="mt-auto flex items-end justify-between gap-1 pt-1.5">
                        <span className="font-bold text-brand-700 tabular">฿{baht(p.price)}</span>
                        <span className={cx('text-xs tabular', p.stock <= 0 ? 'text-rose-600' : p.stock <= p.minStock ? 'text-amber-600' : 'text-slate-400')}>
                          {out ? 'หมด' : `เหลือ ${p.stock}`}
                        </span>
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </section>

      {/* ------------------------------------------------ cart */}
      <aside className="flex max-h-[48dvh] min-h-0 min-w-0 flex-col border-t border-slate-200 bg-white lg:max-h-none lg:border-t-0 lg:border-l">
        <header className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
          <ShoppingBasket className="size-5 text-brand-600" />
          <h2 className="font-semibold">รายการขาย</h2>
          <span className="text-sm text-slate-500">{pieces} ชิ้น</span>
          {cart.length > 0 && (
            <button
              onClick={() => {
                if (cart.length < 3 || confirm('ล้างรายการทั้งหมด?')) updateCart([])
              }}
              className="ml-auto flex items-center gap-1 rounded-lg px-2 py-1 text-sm text-slate-500 hover:bg-rose-50 hover:text-rose-600"
            >
              <Trash2 className="size-4" /> ล้าง
            </button>
          )}
        </header>

        <ul className="scrollbar-thin min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto">
          {cart.length === 0 && (
            <li className="flex flex-col items-center gap-2 px-6 py-12 text-center text-slate-400">
              <ScanBarcode className="size-10" />
              <span>ยิงบาร์โค้ด สแกนด้วยกล้อง หรือแตะสินค้าทางซ้าย</span>
              <span className="text-xs">F2 ช่องค้นหา · F4 กล้อง · F9 ชำระเงิน</span>
            </li>
          )}
          {cart.map(({ product, qty }) => (
            <li key={product.id} className="flex items-center gap-3 px-4 py-2.5">
              <ProductImage id={product.id} name={product.name} version={product.imageVersion} className="size-11 shrink-0 rounded-lg text-base" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{product.name}</p>
                <p className="text-xs text-slate-500 tabular">฿{baht(product.price)}</p>
              </div>
              <div className="flex items-center rounded-xl border border-slate-200">
                <button onClick={() => setQty(product, qty - 1)} className="grid size-8 place-items-center text-slate-500 hover:text-slate-900" aria-label="ลด">
                  <Minus className="size-4" />
                </button>
                <input
                  value={qty}
                  inputMode="numeric"
                  onChange={(e) => {
                    const n = Number.parseInt(e.target.value.replace(/\D/g, '') || '0', 10)
                    if (n > 0) setQty(product, n)
                  }}
                  className="w-10 text-center font-semibold tabular outline-none"
                  aria-label="จำนวน"
                />
                <button onClick={() => setQty(product, qty + 1)} className="grid size-8 place-items-center text-slate-500 hover:text-slate-900" aria-label="เพิ่ม">
                  <Plus className="size-4" />
                </button>
              </div>
              <p className="w-20 text-right font-semibold tabular">{baht(product.price * qty)}</p>
            </li>
          ))}
        </ul>

        <footer className="space-y-2 border-t border-slate-200 bg-slate-50/60 p-4">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="text-slate-600">รวม</span>
            <span className="tabular">฿{baht(subtotal)}</span>
          </div>
          {canDiscount && (
            <label className="flex items-center justify-between gap-3 text-sm">
              <span className="text-slate-600">ส่วนลดท้ายบิล (บาท)</span>
              <MoneyInput value={discount} onValue={setDiscount} placeholder="0.00" className="h-9 w-32" disabled={cart.length === 0} />
            </label>
          )}
          <div className="flex items-end justify-between pt-1">
            <span className="font-semibold">ยอดสุทธิ</span>
            <span className="text-3xl font-bold text-slate-900 tabular">฿{baht(total)}</span>
          </div>
          <Button size="lg" className="h-14 w-full text-lg" disabled={cart.length === 0} onClick={() => setPaying(true)}>
            ชำระเงิน <span className="rounded bg-white/20 px-1.5 text-xs">F9</span>
          </Button>
        </footer>
      </aside>

      <ScanModal open={scanning} onClose={() => setScanning(false)} onCode={(code) => void addByCode(code)} />
      <PaymentModal open={paying} total={total} promptpay={settings?.payment.promptpay ?? ''} onClose={() => setPaying(false)} onConfirm={pay} />
    </div>
  )
}
