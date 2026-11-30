import { useEffect, useState } from 'react'
import { Modal } from '../components/Modal'
import { useToast } from '../components/Toast'
import { Badge, Button, Field, Input, Loading, MoneyInput } from '../components/ui'
import { api, call } from '../lib/api'
import { useAction, useLoad } from '../lib/hooks'
import { baht } from '../../shared/money'
import { thaiDateTime } from '../../shared/dates'
import type { MovementType, Product } from '../../shared/types'

const toInt = (text: string) => Number.parseInt(text.replace(/[^\d-]/g, ''), 10)

/** Goods in from a supplier */
export function ReceiveDialog({ product, onClose, onDone }: { product: Product | null; onClose: () => void; onDone: (p: Product) => void }) {
  const toast = useToast()
  const saving = useAction()
  const [qty, setQty] = useState('')
  const [unitCost, setUnitCost] = useState<number | null>(null)
  const [note, setNote] = useState('')
  useEffect(() => {
    setQty('')
    setUnitCost(product?.cost ?? null)
    setNote('')
  }, [product])

  const save = () =>
    saving.run(async () => {
      const n = toInt(qty)
      if (!product || !(n > 0)) return toast.error('กรุณาใส่จำนวนที่รับเข้า')
      try {
        const updated = await call(api.stock.receive.post({ productId: product.id, qty: n, unitCost, note: note.trim() || null }))
        toast.success(`รับเข้า ${product.name} +${n} ${product.unit}`)
        onDone(updated)
      } catch (err) {
        toast.error(err)
      }
    })

  return (
    <Modal
      open={product !== null}
      onClose={onClose}
      title={`รับสินค้าเข้า: ${product?.name ?? ''}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button busy={saving.busy} onClick={() => void save()}>
            บันทึกรับเข้า
          </Button>
        </>
      }
    >
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <Field label={`จำนวนที่รับเข้า (${product?.unit ?? ''})`} hint={product ? `ตอนนี้มี ${product.stock} → จะเป็น ${product.stock + (toInt(qty) || 0)}` : undefined}>
          <Input autoFocus inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ''))} className="text-right text-lg tabular" />
        </Field>
        <Field label="ต้นทุนต่อหน่วย (บาท)" hint="ระบบคิดต้นทุนเฉลี่ยให้อัตโนมัติ">
          <MoneyInput value={unitCost} onValue={setUnitCost} />
        </Field>
        <Field label="หมายเหตุ" className="sm:col-span-2">
          <Input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="เช่น ร้านค้าส่ง / เลขที่ใบส่งของ" />
        </Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

/** Stock count: type what is really on the shelf */
export function AdjustDialog({ product, onClose, onDone }: { product: Product | null; onClose: () => void; onDone: (p: Product) => void }) {
  const toast = useToast()
  const saving = useAction()
  const [count, setCount] = useState('')
  const [note, setNote] = useState('นับสต็อก')
  useEffect(() => {
    setCount(product ? String(product.stock) : '')
    setNote('นับสต็อก')
  }, [product])
  const n = toInt(count)
  const diff = product && !Number.isNaN(n) ? n - product.stock : 0

  const save = () =>
    saving.run(async () => {
      if (!product || Number.isNaN(n)) return toast.error('กรุณาใส่จำนวนที่นับได้')
      try {
        const updated = await call(api.stock.adjust.post({ productId: product.id, stock: n, note: note.trim() || null }))
        toast.success(diff === 0 ? 'สต็อกตรงกันแล้ว' : `ปรับสต็อก ${product.name} ${diff > 0 ? '+' : ''}${diff}`)
        onDone(updated)
      } catch (err) {
        toast.error(err)
      }
    })

  return (
    <Modal
      open={product !== null}
      onClose={onClose}
      title={`นับสต็อก: ${product?.name ?? ''}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button busy={saving.busy} onClick={() => void save()}>
            บันทึกยอดที่นับได้
          </Button>
        </>
      }
    >
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <Field
          label={`จำนวนที่นับได้จริง (${product?.unit ?? ''})`}
          hint={product && !Number.isNaN(n) ? (diff === 0 ? 'ตรงกับในระบบ' : `ในระบบมี ${product.stock} · ${diff > 0 ? 'เกิน' : 'ขาด'} ${Math.abs(diff)}`) : undefined}
        >
          <Input autoFocus inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value.replace(/[^\d-]/g, ''))} className="text-right text-lg tabular" />
        </Field>
        <Field label="เหตุผล">
          <Input value={note} maxLength={200} list="adjust-reasons" onChange={(e) => setNote(e.target.value)} />
          <datalist id="adjust-reasons">
            {['นับสต็อก', 'สินค้าเสีย/หมดอายุ', 'สินค้าหาย', 'ใช้ในร้าน', 'แก้ไขยอดที่บันทึกผิด'].map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
        </Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

const TYPE: Record<MovementType, { label: string; tone: 'green' | 'blue' | 'amber' | 'red' | 'slate' }> = {
  initial: { label: 'ยอดยกมา', tone: 'slate' },
  receive: { label: 'รับเข้า', tone: 'green' },
  adjust: { label: 'ปรับยอด', tone: 'amber' },
  sale: { label: 'ขาย', tone: 'blue' },
  void: { label: 'ยกเลิกบิล', tone: 'red' },
}

/** Every stock change of one product */
export function HistoryDialog({ product, onClose }: { product: Product | null; onClose: () => void }) {
  const history = useLoad(async () => (product ? call(api.stock.movements.get({ query: { productId: product.id, limit: 300 } })) : []), [product?.id])
  return (
    <Modal open={product !== null} onClose={onClose} size="lg" title={`ประวัติสต็อก: ${product?.name ?? ''}`}>
      {history.loading ? (
        <Loading />
      ) : (
        <div className="max-h-[60vh] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-white text-left text-slate-500">
              <tr>
                <th className="py-2 font-medium">วันเวลา</th>
                <th className="py-2 font-medium">รายการ</th>
                <th className="py-2 text-right font-medium">จำนวน</th>
                <th className="py-2 text-right font-medium">คงเหลือ</th>
                <th className="py-2 pl-3 font-medium">หมายเหตุ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(history.data ?? []).map((m) => (
                <tr key={m.id}>
                  <td className="py-2 whitespace-nowrap text-slate-600">{thaiDateTime(m.createdAt)}</td>
                  <td className="py-2">
                    <Badge tone={TYPE[m.type].tone}>{TYPE[m.type].label}</Badge>
                  </td>
                  <td className={'py-2 text-right font-semibold tabular ' + (m.qty > 0 ? 'text-emerald-700' : 'text-rose-600')}>
                    {m.qty > 0 ? '+' : ''}
                    {m.qty}
                  </td>
                  <td className="py-2 text-right tabular">{m.balance}</td>
                  <td className="py-2 pl-3 text-slate-600">
                    {m.note}
                    {m.unitCost !== null && m.type === 'receive' && <span className="text-slate-400"> · ทุน ฿{baht(m.unitCost)}</span>}
                    {m.createdBy && <span className="text-slate-400"> · {m.createdBy}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {history.data?.length === 0 && <p className="py-8 text-center text-slate-400">ยังไม่มีประวัติ</p>}
        </div>
      )}
    </Modal>
  )
}
