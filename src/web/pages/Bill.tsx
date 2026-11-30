import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { ArrowLeft, Ban, CircleCheckBig, Printer, ShoppingCart } from 'lucide-react'
import { Modal } from '../components/Modal'
import { PrintPageSize, Receipt } from '../components/Receipt'
import { useToast } from '../components/Toast'
import { Badge, Button, ErrorBox, Input, Loading, Segmented } from '../components/ui'
import { api, call } from '../lib/api'
import { useAction, useHotkey, useLoad } from '../lib/hooks'
import { useSession } from '../lib/session'
import { baht } from '../../shared/money'
import { RECEIPT_SIZES, type ReceiptSize } from '../../shared/types'

const SIZE_LABEL: Record<ReceiptSize, string> = { '58mm': 'สลิป 58 มม.', '80mm': 'สลิป 80 มม.', A5: 'A5', A4: 'A4' }

export default function Bill() {
  const { id = '' } = useParams()
  const [search] = useSearchParams()
  const justSold = search.get('new') === '1'
  const navigate = useNavigate()
  const toast = useToast()
  const { settings, user } = useSession()
  const bill = useLoad(() => call(api.sales({ id }).get()), [id])
  const [size, setSize] = useState<ReceiptSize | null>(null)
  const [voidOpen, setVoidOpen] = useState(false)
  const [reason, setReason] = useState('')
  const voiding = useAction()

  const layout = size ?? settings?.receipt.size ?? '80mm'
  const back = () => navigate(justSold ? '/' : '/bills')
  useHotkey('F9', back)
  useHotkey('Escape', back, !voidOpen)

  if (bill.loading && !bill.data) return <Loading />
  if (bill.error || !bill.data || !settings) return <ErrorBox message={bill.error ?? 'ไม่พบบิล'} onRetry={bill.reload} />
  const sale = bill.data

  const doVoid = () =>
    voiding.run(async () => {
      try {
        bill.setData(await call(api.sales({ id }).void.post({ reason: reason.trim() })))
        setVoidOpen(false)
        toast.success('ยกเลิกบิลแล้ว สินค้าถูกคืนเข้าสต็อก')
      } catch (err) {
        toast.error(err)
      }
    })

  return (
    <div className="min-h-full bg-slate-200/60 print:min-h-0 print:bg-white">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur print:hidden">
        <Button variant={justSold ? 'primary' : 'ghost'} icon={justSold ? <ShoppingCart className="size-4" /> : <ArrowLeft className="size-4" />} onClick={back}>
          {justSold ? 'ขายบิลใหม่ (F9)' : 'กลับ'}
        </Button>
        <span className="font-semibold tabular">บิล {sale.billNo}</span>
        {sale.status === 'void' ? <Badge tone="red">ยกเลิกแล้ว</Badge> : <Badge tone="green">ชำระแล้ว</Badge>}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Segmented value={layout} onChange={setSize} options={RECEIPT_SIZES.map((s) => ({ value: s, label: SIZE_LABEL[s] }))} />
          <Button variant="secondary" icon={<Printer className="size-4" />} onClick={() => window.print()}>
            พิมพ์
          </Button>
          {user?.role === 'owner' && sale.status === 'paid' && (
            <Button variant="outline" icon={<Ban className="size-4" />} onClick={() => setVoidOpen(true)}>
              ยกเลิกบิล
            </Button>
          )}
        </div>
      </div>

      {justSold && sale.status === 'paid' && (
        <div className="mx-auto mt-4 flex max-w-xl items-center justify-between gap-4 rounded-2xl bg-emerald-600 px-6 py-4 text-white shadow-lg print:hidden">
          <div className="flex items-center gap-3">
            <CircleCheckBig className="size-8" />
            <div>
              <p className="font-semibold">ขายสำเร็จ ฿{baht(sale.total)}</p>
              <p className="text-sm text-emerald-100">{sale.transferAmount > 0 && sale.cashAmount === 0 ? 'รับโอนครบแล้ว' : `รับเงินสด ฿${baht(sale.received)}`}</p>
            </div>
          </div>
          {sale.cashAmount > 0 && (
            <div className="text-right">
              <p className="text-sm text-emerald-100">เงินทอน</p>
              <p className="text-4xl font-bold tabular">฿{baht(sale.changeDue)}</p>
            </div>
          )}
        </div>
      )}

      <div className="flex justify-center overflow-x-auto p-4 sm:p-8 print:block print:overflow-visible print:p-0">
        <div className="bg-white p-5 shadow-xl ring-1 ring-slate-200 print:p-0 print:shadow-none print:ring-0">
          <Receipt sale={sale} settings={settings} size={layout} />
        </div>
      </div>
      <PrintPageSize size={layout} />

      <Modal
        open={voidOpen}
        onClose={() => setVoidOpen(false)}
        title={`ยกเลิกบิล ${sale.billNo}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setVoidOpen(false)}>
              ไม่ยกเลิก
            </Button>
            <Button variant="danger" busy={voiding.busy} disabled={!reason.trim()} onClick={() => void doVoid()}>
              ยืนยันยกเลิกบิล
            </Button>
          </>
        }
      >
        <p className="text-slate-600">สินค้าในบิลจะถูกคืนเข้าสต็อก และบิลจะไม่ถูกนับในยอดขาย แต่ยังเปิดดูย้อนหลังได้</p>
        <Input className="mt-3" autoFocus placeholder="เหตุผล เช่น ลูกค้าเปลี่ยนใจ, คิดเงินผิด" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
      </Modal>
    </div>
  )
}
