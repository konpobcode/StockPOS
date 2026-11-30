import { useEffect, useMemo, useState } from 'react'
import { ArrowLeftRight, Banknote, Landmark } from 'lucide-react'
import { Modal } from '../components/Modal'
import { NumPad } from '../components/NumPad'
import { PromptPayQr } from '../components/PromptPayQr'
import { useToast } from '../components/Toast'
import { Button, Segmented, cx } from '../components/ui'
import { useAction } from '../lib/hooks'
import { baht, toSatang } from '../../shared/money'
import { settlePayment, type PaymentInput } from '../../shared/payment'
import type { PaymentMethod } from '../../shared/types'

const NOTES = [2000, 5000, 10000, 50000, 100000] // 20, 50, 100, 500, 1000 baht in satang

/** Exact amount plus the next amounts a customer usually hands over */
function quickAmounts(due: number): number[] {
  const options = new Set<number>([due])
  for (const note of NOTES) {
    const rounded = Math.ceil(due / note) * note
    if (rounded > due) options.add(rounded)
  }
  return [...options].sort((a, b) => a - b).slice(0, 5)
}

const parse = (text: string) => (text.trim() ? toSatang(text) : NaN)

export function PaymentModal({
  open,
  total,
  promptpay,
  onClose,
  onConfirm,
}: {
  open: boolean
  total: number
  promptpay: string
  onClose: () => void
  onConfirm: (payment: PaymentInput) => Promise<void>
}) {
  const toast = useToast()
  const { busy, run } = useAction()
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [received, setReceived] = useState('')
  const [transfer, setTransfer] = useState('')
  const [target, setTarget] = useState<'received' | 'transfer'>('received')

  useEffect(() => {
    if (!open) return
    setMethod('cash')
    setReceived('')
    setTransfer('')
    setTarget('received')
  }, [open])

  useEffect(() => setTarget(method === 'mixed' ? 'transfer' : 'received'), [method])

  const transferValue = method === 'mixed' ? parse(transfer) : 0
  const cashDue = method === 'mixed' ? total - (Number.isNaN(transferValue) ? 0 : transferValue) : total
  // an empty "received" box means the customer paid the exact amount
  const receivedValue = method === 'transfer' ? 0 : received.trim() ? parse(received) : cashDue
  const payment: PaymentInput = {
    method,
    received: Number.isNaN(receivedValue) ? -1 : receivedValue,
    transferAmount: method === 'mixed' ? (Number.isNaN(transferValue) ? 0 : transferValue) : 0,
  }
  const result = settlePayment(total, payment)
  const quick = useMemo(() => quickAmounts(Math.max(cashDue, 0)), [cashDue])

  const confirm = () =>
    run(async () => {
      if (!result.ok) return toast.error(result.message)
      try {
        await onConfirm(payment)
      } catch (err) {
        toast.error(err)
      }
    })

  const padValue = target === 'transfer' ? transfer : received
  const setPad = target === 'transfer' ? setTransfer : setReceived

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="ชำระเงิน"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            ยกเลิก (Esc)
          </Button>
          <Button size="lg" busy={busy} disabled={!result.ok} onClick={() => void confirm()} className="min-w-56">
            ยืนยันชำระเงิน (Enter)
          </Button>
        </>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void confirm()
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-900 px-5 py-4 text-white">
          <span className="text-slate-300">ยอดที่ต้องชำระ</span>
          <span className="text-4xl font-bold tabular">฿{baht(total)}</span>
        </div>

        <Segmented
          className="mt-4 w-full [&>button]:flex-1"
          value={method}
          onChange={setMethod}
          options={[
            { value: 'cash', label: <span className="flex items-center justify-center gap-1.5"><Banknote className="size-4" />เงินสด</span> },
            { value: 'transfer', label: <span className="flex items-center justify-center gap-1.5"><Landmark className="size-4" />โอน / พร้อมเพย์</span> },
            { value: 'mixed', label: <span className="flex items-center justify-center gap-1.5"><ArrowLeftRight className="size-4" />เงินสด + โอน</span> },
          ]}
        />

        <div className="mt-4 grid gap-5 md:grid-cols-2">
          <div className="space-y-3">
            {method === 'transfer' && (
              <div className="flex flex-col items-center gap-2 rounded-2xl border border-slate-200 p-4 text-center">
                {promptpay ? <PromptPayQr id={promptpay} amount={total} /> : <p className="py-6 text-slate-500">ตั้งเลขพร้อมเพย์ในหน้า "ตั้งค่า" เพื่อแสดง QR พร้อมยอดเงิน</p>}
                <p className="text-sm text-slate-600">ตรวจว่าเงินเข้าบัญชีแล้วจึงกดยืนยัน</p>
              </div>
            )}

            {method === 'mixed' && (
              <label className="block">
                <span className="text-sm font-medium text-slate-600">ยอดที่ลูกค้าโอน</span>
                <input
                  value={transfer}
                  inputMode="decimal"
                  autoFocus
                  onFocus={() => setTarget('transfer')}
                  onChange={(e) => setTransfer(e.target.value.replace(/[^\d.]/g, ''))}
                  placeholder="0.00"
                  className={cx('mt-1 h-14 w-full rounded-xl border-2 px-4 text-right text-2xl font-semibold tabular outline-none', target === 'transfer' ? 'border-sky-500' : 'border-slate-200')}
                />
                {promptpay && transferValue > 0 && transferValue < total && (
                  <div className="mt-3 flex justify-center">
                    <PromptPayQr id={promptpay} amount={transferValue} size={150} />
                  </div>
                )}
              </label>
            )}

            {method !== 'transfer' && (
              <label className="block">
                <span className="text-sm font-medium text-slate-600">
                  รับเงินสดมา {method === 'mixed' && cashDue > 0 && <span className="text-slate-400">(ส่วนเงินสด ฿{baht(cashDue)})</span>}
                </span>
                <input
                  value={received}
                  inputMode="decimal"
                  autoFocus={method === 'cash'}
                  onFocus={() => setTarget('received')}
                  onChange={(e) => setReceived(e.target.value.replace(/[^\d.]/g, ''))}
                  placeholder={baht(Math.max(cashDue, 0))}
                  className={cx('mt-1 h-14 w-full rounded-xl border-2 px-4 text-right text-2xl font-semibold tabular outline-none', target === 'received' ? 'border-brand-500' : 'border-slate-200')}
                />
                <div className="mt-2 flex flex-wrap gap-2">
                  {quick.map((amount, i) => (
                    <button
                      key={amount}
                      type="button"
                      onClick={() => {
                        setReceived(String(amount / 100))
                        setTarget('received')
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold tabular hover:border-brand-400 hover:bg-brand-50"
                    >
                      {i === 0 ? 'พอดี' : `฿${baht(amount).replace('.00', '')}`}
                    </button>
                  ))}
                </div>
              </label>
            )}

            <div className={cx('rounded-2xl px-5 py-4', result.ok ? 'bg-emerald-50' : 'bg-rose-50')}>
              {result.ok ? (
                <div className="flex items-center justify-between">
                  <span className="text-emerald-800">เงินทอน</span>
                  <span className="text-4xl font-bold text-emerald-700 tabular">฿{baht(result.changeDue)}</span>
                </div>
              ) : (
                <p className="font-medium text-rose-700">{result.message}</p>
              )}
            </div>
          </div>

          {method !== 'transfer' && (
            <div className="hidden md:block">
              <NumPad value={padValue} onChange={setPad} />
            </div>
          )}
        </div>
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}
