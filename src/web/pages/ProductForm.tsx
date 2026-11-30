import { useEffect, useRef, useState } from 'react'
import { Camera, ImagePlus, Plus, Trash2, Wand2 } from 'lucide-react'
import { Modal } from '../components/Modal'
import { ProductImage } from '../components/ProductImage'
import { ScanModal } from '../components/ScanModal'
import { useToast } from '../components/Toast'
import { Button, Field, Input, MoneyInput, Select, Toggle } from '../components/ui'
import { api, call } from '../lib/api'
import { shrinkImage } from '../lib/device'
import { useAction } from '../lib/hooks'
import { baht } from '../../shared/money'
import type { Category, Product } from '../../shared/types'

const UNITS = ['ชิ้น', 'ขวด', 'กระป๋อง', 'ซอง', 'ถุง', 'กล่อง', 'แพ็ค', 'แก้ว', 'จาน', 'กิโลกรัม', 'โหล', 'อัน']

/** In-store EAN-13 barcode (prefix 2 = for use inside the shop) with a valid check digit */
function makeShopBarcode(): string {
  const digits = '2' + Array.from({ length: 11 }, () => Math.floor(Math.random() * 10)).join('')
  const sum = [...digits].reduce((total, d, i) => total + Number(d) * (i % 2 ? 3 : 1), 0)
  return digits + ((10 - (sum % 10)) % 10)
}

const toInt = (text: string) => {
  const n = Number.parseInt(text.replace(/\D/g, ''), 10)
  return Number.isNaN(n) ? 0 : n
}

export function ProductForm({
  open,
  product,
  categories,
  onClose,
  onSaved,
  onCategoryCreated,
}: {
  open: boolean
  product: Product | null
  categories: Category[]
  onClose: () => void
  onSaved: (product: Product) => void
  onCategoryCreated: (category: Category) => void
}) {
  const toast = useToast()
  const saving = useAction()
  const fileInput = useRef<HTMLInputElement>(null)
  const isNew = product === null

  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [unit, setUnit] = useState('ชิ้น')
  const [price, setPrice] = useState<number | null>(null)
  const [cost, setCost] = useState<number | null>(null)
  const [initialStock, setInitialStock] = useState('')
  const [minStock, setMinStock] = useState('')
  const [active, setActive] = useState(true)
  const [newImage, setNewImage] = useState<{ file: File; url: string } | null>(null)
  const [removeImage, setRemoveImage] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [newCategory, setNewCategory] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setName(product?.name ?? '')
    setCode(product?.code ?? '')
    setCategoryId(product?.categoryId ?? '')
    setUnit(product?.unit ?? 'ชิ้น')
    setPrice(product?.price ?? null)
    setCost(product?.cost ?? null)
    setInitialStock('')
    setMinStock(product ? String(product.minStock) : '')
    setActive(product?.active ?? true)
    setNewImage(null)
    setRemoveImage(false)
    setNewCategory(null)
  }, [open, product])

  useEffect(
    () => () => {
      if (newImage) URL.revokeObjectURL(newImage.url)
    },
    [newImage],
  )

  const pickImage = async (file: File | undefined) => {
    if (!file) return
    try {
      const small = await shrinkImage(file)
      setNewImage({ file: small, url: URL.createObjectURL(small) })
      setRemoveImage(false)
    } catch {
      toast.error('เปิดไฟล์รูปนี้ไม่ได้')
    }
  }

  const addCategory = async () => {
    if (!newCategory?.trim()) return setNewCategory(null)
    try {
      const category = await call(api.categories.post({ name: newCategory.trim() }))
      onCategoryCreated(category)
      setCategoryId(category.id)
      setNewCategory(null)
    } catch (err) {
      toast.error(err)
    }
  }

  const save = () =>
    saving.run(async () => {
      if (!name.trim()) return toast.error('กรุณาใส่ชื่อสินค้า')
      if (price === null) return toast.error('กรุณาใส่ราคาขาย')
      const fields = { name: name.trim(), code: code.trim() || null, categoryId: categoryId || null, unit: unit.trim() || 'ชิ้น', price, cost: cost ?? 0, minStock: toInt(minStock) }
      try {
        let saved = isNew ? await call(api.products.post({ ...fields, initialStock: toInt(initialStock) })) : await call(api.products({ id: product.id }).patch({ ...fields, active }))
        if (newImage) saved = await call(api.products({ id: saved.id }).image.put({ image: newImage.file }))
        else if (removeImage && saved.imageVersion !== null) saved = await call(api.products({ id: saved.id }).image.delete())
        toast.success(isNew ? `เพิ่ม "${saved.name}" แล้ว` : 'บันทึกแล้ว')
        onSaved(saved)
      } catch (err) {
        toast.error(err)
      }
    })

  const margin = price !== null && cost !== null && price > 0 ? price - cost : null
  const showExisting = !newImage && !removeImage && product?.imageVersion != null

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={isNew ? 'เพิ่มสินค้าใหม่' : `แก้ไขสินค้า`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button busy={saving.busy} onClick={() => void save()} className="min-w-28">
            บันทึก
          </Button>
        </>
      }
    >
      <form
        className="grid gap-5 sm:grid-cols-[170px_1fr]"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        {/* picture */}
        <div>
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              void pickImage(e.dataTransfer.files[0])
            }}
            className="group relative grid aspect-square w-full place-items-center overflow-hidden rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 text-slate-400 hover:border-brand-400"
          >
            {newImage ? (
              <img src={newImage.url} alt="" className="size-full object-cover" />
            ) : showExisting ? (
              <ProductImage id={product.id} name={product.name} version={product.imageVersion} className="size-full" />
            ) : (
              <span className="flex flex-col items-center gap-1 text-sm">
                <ImagePlus className="size-8" />
                เพิ่มรูปสินค้า
              </span>
            )}
          </button>
          <input ref={fileInput} type="file" accept="image/*" hidden onChange={(e) => void pickImage(e.target.files?.[0])} />
          {(newImage || showExisting) && (
            <button
              type="button"
              onClick={() => {
                setNewImage(null)
                setRemoveImage(true)
              }}
              className="mt-2 flex w-full items-center justify-center gap-1 text-sm text-slate-500 hover:text-rose-600"
            >
              <Trash2 className="size-4" /> ลบรูป
            </button>
          )}
          <p className="mt-1 text-center text-xs text-slate-400">ย่อรูปให้อัตโนมัติ</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="ชื่อสินค้า *" className="sm:col-span-2">
            <Input autoFocus value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="เช่น น้ำดื่ม 600 มล." />
          </Field>
          <Field label="รหัส / บาร์โค้ด" hint="ยิงบาร์โค้ดใส่ช่องนี้ได้เลย" className="sm:col-span-2">
            <div className="flex gap-2">
              <Input value={code} maxLength={120} onChange={(e) => setCode(e.target.value)} placeholder="สแกน หรือพิมพ์รหัส" className="font-mono" />
              <Button variant="outline" icon={<Camera className="size-4" />} onClick={() => setScanning(true)} title="สแกนด้วยกล้อง" />
              <Button variant="outline" icon={<Wand2 className="size-4" />} onClick={() => setCode(makeShopBarcode())} title="สร้างรหัสให้" />
            </div>
          </Field>
          <Field label="หมวดหมู่">
            {newCategory === null ? (
              <div className="flex gap-2">
                <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                  <option value="">— ไม่ระบุ —</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
                <Button variant="outline" icon={<Plus className="size-4" />} onClick={() => setNewCategory('')} title="เพิ่มหมวดหมู่" />
              </div>
            ) : (
              <div className="flex gap-2">
                <Input
                  autoFocus
                  value={newCategory}
                  placeholder="ชื่อหมวดหมู่ใหม่"
                  onChange={(e) => setNewCategory(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      void addCategory()
                    }
                  }}
                />
                <Button variant="secondary" onClick={() => void addCategory()}>
                  เพิ่ม
                </Button>
              </div>
            )}
          </Field>
          <Field label="หน่วยนับ">
            <Input value={unit} list="units" maxLength={20} onChange={(e) => setUnit(e.target.value)} />
            <datalist id="units">
              {UNITS.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
          </Field>
          <Field label="ราคาขาย (บาท) *">
            <MoneyInput value={price} onValue={setPrice} placeholder="0.00" />
          </Field>
          <Field label="ต้นทุน (บาท)" hint={margin !== null ? `กำไรต่อ${unit || 'ชิ้น'} ฿${baht(margin)}${price ? ` (${Math.round((margin / price) * 100)}%)` : ''}` : 'ใช้คำนวณกำไรในหน้าสรุปยอด'}>
            <MoneyInput value={cost} onValue={setCost} placeholder="0.00" />
          </Field>
          {isNew ? (
            <Field label="จำนวนในสต็อกตอนนี้">
              <Input inputMode="numeric" value={initialStock} onChange={(e) => setInitialStock(e.target.value.replace(/\D/g, ''))} placeholder="0" className="text-right tabular" />
            </Field>
          ) : (
            <Field label="สต็อกคงเหลือ" hint="เปลี่ยนด้วยปุ่ม รับเข้า / นับสต็อก">
              <Input value={product.stock} disabled className="text-right tabular" />
            </Field>
          )}
          <Field label="แจ้งเตือนเมื่อเหลือไม่เกิน">
            <Input inputMode="numeric" value={minStock} onChange={(e) => setMinStock(e.target.value.replace(/\D/g, ''))} placeholder="0" className="text-right tabular" />
          </Field>
          {!isNew && (
            <div className="sm:col-span-2">
              <Toggle checked={active} onChange={setActive} label={active ? 'เปิดขาย (แสดงในหน้าขาย)' : 'ปิดขาย (ซ่อนจากหน้าขาย ประวัติยังอยู่)'} />
            </div>
          )}
        </div>
        <button type="submit" hidden />
      </form>
      <ScanModal open={scanning} keepOpen={false} onClose={() => setScanning(false)} onCode={setCode} title="สแกนบาร์โค้ดของสินค้า" />
    </Modal>
  )
}
