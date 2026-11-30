import { useMemo, useState } from 'react'
import { ClipboardCheck, FolderCog, History, PackagePlus, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { Modal } from '../components/Modal'
import { ProductImage } from '../components/ProductImage'
import { useToast } from '../components/Toast'
import { Badge, Button, Card, ErrorBox, Input, Loading, Segmented, Select } from '../components/ui'
import { api, call } from '../lib/api'
import { useLoad } from '../lib/hooks'
import { baht } from '../../shared/money'
import type { Category, Product } from '../../shared/types'
import { ProductForm } from './ProductForm'
import { AdjustDialog, HistoryDialog, ReceiveDialog } from './StockDialogs'

type Filter = 'active' | 'low' | 'inactive'

export default function Products() {
  const [filter, setFilter] = useState<Filter>('active')
  const [q, setQ] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const data = useLoad(async () => {
    const [products, categories] = await Promise.all([call(api.products.get({ query: { status: filter } })), call(api.categories.get())])
    return { products, categories }
  }, [filter])

  const [editing, setEditing] = useState<Product | 'new' | null>(null)
  const [receiving, setReceiving] = useState<Product | null>(null)
  const [adjusting, setAdjusting] = useState<Product | null>(null)
  const [history, setHistory] = useState<Product | null>(null)
  const [managingCategories, setManagingCategories] = useState(false)

  const categories = data.data?.categories ?? []
  const categoryName = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories])
  const products = useMemo(() => {
    const term = q.trim().toLowerCase()
    return (data.data?.products ?? []).filter(
      (p) => (!categoryId || p.categoryId === categoryId) && (!term || p.name.toLowerCase().includes(term) || p.code?.toLowerCase().includes(term)),
    )
  }, [data.data, q, categoryId])
  const stockValue = products.reduce((sum, p) => sum + Math.max(p.stock, 0) * p.cost, 0)

  /** put a changed product back into the list without reloading everything */
  const replace = (product: Product) =>
    data.setData((current) => {
      if (!current) return current
      const exists = current.products.some((p) => p.id === product.id)
      const keep = filter === 'inactive' ? !product.active : product.active && (filter !== 'low' || product.stock <= product.minStock)
      const list = exists ? current.products.map((p) => (p.id === product.id ? product : p)) : [product, ...current.products]
      return { ...current, products: keep ? list : list.filter((p) => p.id !== product.id) }
    })

  return (
    <div className="mx-auto max-w-6xl p-4 lg:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold">สินค้าและสต็อก</h1>
          <p className="text-slate-500">
            {products.length} รายการ · มูลค่าสต็อกตามทุน ฿{baht(stockValue)}
          </p>
        </div>
        <Button variant="outline" icon={<FolderCog className="size-4" />} onClick={() => setManagingCategories(true)}>
          หมวดหมู่
        </Button>
        <Button icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>
          เพิ่มสินค้า
        </Button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Segmented
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'active', label: 'กำลังขาย' },
            { value: 'low', label: 'ใกล้หมด' },
            { value: 'inactive', label: 'ปิดขาย' },
          ]}
        />
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อ หรือรหัส/บาร์โค้ด" className="pl-9" />
        </div>
        <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="w-48">
          <option value="">ทุกหมวดหมู่</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </div>

      <Card className="mt-4 overflow-hidden">
        {data.loading && !data.data ? (
          <Loading />
        ) : data.error ? (
          <ErrorBox message={data.error} onRetry={data.reload} />
        ) : products.length === 0 ? (
          <div className="py-14 text-center text-slate-400">{filter === 'low' ? 'ไม่มีสินค้าใกล้หมด 👍' : 'ไม่มีสินค้า'}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">สินค้า</th>
                  <th className="hidden px-4 py-2.5 font-medium md:table-cell">หมวดหมู่</th>
                  <th className="px-4 py-2.5 text-right font-medium">ราคาขาย</th>
                  <th className="hidden px-4 py-2.5 text-right font-medium sm:table-cell">ต้นทุน</th>
                  <th className="px-4 py-2.5 text-right font-medium">คงเหลือ</th>
                  <th className="px-4 py-2.5 text-right font-medium">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2">
                      <div className="flex items-center gap-3">
                        <ProductImage id={p.id} name={p.name} version={p.imageVersion} className="size-11 shrink-0 rounded-lg text-base" />
                        <div className="min-w-0">
                          <p className="truncate font-medium">{p.name}</p>
                          <p className="font-mono text-xs text-slate-400">{p.code ?? 'ไม่มีรหัส'}</p>
                        </div>
                      </div>
                    </td>
                    <td className="hidden px-4 py-2 text-slate-600 md:table-cell">{p.categoryId ? categoryName.get(p.categoryId) : '-'}</td>
                    <td className="px-4 py-2 text-right font-semibold tabular">{baht(p.price)}</td>
                    <td className="hidden px-4 py-2 text-right text-slate-500 tabular sm:table-cell">{baht(p.cost)}</td>
                    <td className="px-4 py-2 text-right">
                      <Badge tone={p.stock <= 0 ? 'red' : p.stock <= p.minStock ? 'amber' : 'green'} className="tabular">
                        {p.stock} {p.unit}
                      </Badge>
                    </td>
                    <td className="px-4 py-2">
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" icon={<PackagePlus className="size-4 text-emerald-600" />} onClick={() => setReceiving(p)} title="รับสินค้าเข้า">
                          <span className="hidden xl:inline">รับเข้า</span>
                        </Button>
                        <Button size="sm" variant="ghost" icon={<ClipboardCheck className="size-4 text-amber-600" />} onClick={() => setAdjusting(p)} title="นับสต็อก / ปรับยอด">
                          <span className="hidden xl:inline">นับสต็อก</span>
                        </Button>
                        <Button size="sm" variant="ghost" icon={<History className="size-4" />} onClick={() => setHistory(p)} title="ประวัติสต็อก" />
                        <Button size="sm" variant="ghost" icon={<Pencil className="size-4" />} onClick={() => setEditing(p)} title="แก้ไข" />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <ProductForm
        open={editing !== null}
        product={editing === 'new' ? null : editing}
        categories={categories}
        onClose={() => setEditing(null)}
        onSaved={(product) => {
          replace(product)
          setEditing(null)
        }}
        onCategoryCreated={(category) => data.setData((current) => current && { ...current, categories: [...current.categories, category] })}
      />
      <ReceiveDialog
        product={receiving}
        onClose={() => setReceiving(null)}
        onDone={(product) => {
          replace(product)
          setReceiving(null)
        }}
      />
      <AdjustDialog
        product={adjusting}
        onClose={() => setAdjusting(null)}
        onDone={(product) => {
          replace(product)
          setAdjusting(null)
        }}
      />
      <HistoryDialog product={history} onClose={() => setHistory(null)} />
      <CategoryManager open={managingCategories} categories={categories} onClose={() => setManagingCategories(false)} onChanged={data.reload} />
    </div>
  )
}

function CategoryManager({ open, categories, onClose, onChanged }: { open: boolean; categories: Category[]; onClose: () => void; onChanged: () => void }) {
  const toast = useToast()
  const [name, setName] = useState('')
  const act = async (action: () => Promise<unknown>, message: string) => {
    try {
      await action()
      toast.success(message)
      onChanged()
    } catch (err) {
      toast.error(err)
    }
  }
  return (
    <Modal open={open} onClose={onClose} title="หมวดหมู่สินค้า">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim()) void act(() => call(api.categories.post({ name: name.trim() })), 'เพิ่มหมวดหมู่แล้ว').then(() => setName(''))
        }}
      >
        <Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="ชื่อหมวดหมู่ใหม่" />
        <Button type="submit" icon={<Plus className="size-4" />}>
          เพิ่ม
        </Button>
      </form>
      <ul className="mt-4 divide-y divide-slate-100">
        {categories.map((c) => (
          <li key={c.id} className="flex items-center gap-2 py-2">
            <span className="flex-1">{c.name}</span>
            <Button
              size="sm"
              variant="ghost"
              icon={<Pencil className="size-4" />}
              onClick={() => {
                const next = prompt('ชื่อหมวดหมู่', c.name)?.trim()
                if (next && next !== c.name) void act(() => call(api.categories({ id: c.id }).patch({ name: next })), 'เปลี่ยนชื่อแล้ว')
              }}
            />
            <Button
              size="sm"
              variant="ghost"
              icon={<Trash2 className="size-4 text-rose-500" />}
              onClick={() => {
                if (confirm(`ลบหมวดหมู่ "${c.name}"? (สินค้าในหมวดนี้จะยังอยู่ แค่ไม่มีหมวดหมู่)`)) void act(() => call(api.categories({ id: c.id }).delete()), 'ลบหมวดหมู่แล้ว')
              }}
            />
          </li>
        ))}
        {categories.length === 0 && <li className="py-6 text-center text-slate-400">ยังไม่มีหมวดหมู่</li>}
      </ul>
    </Modal>
  )
}
