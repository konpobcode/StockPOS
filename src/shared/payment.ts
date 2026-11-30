// Payment rules shared by the sales screen (to show change) and the server (to save the bill).
import { baht } from './money'
import type { PaymentMethod } from './types'

export interface PaymentInput {
  method: PaymentMethod
  /** cash handed over by the customer (cash and mixed) */
  received: number
  /** amount paid by transfer (mixed only) */
  transferAmount: number
}

export interface Settlement {
  cashAmount: number
  transferAmount: number
  received: number
  changeDue: number
}

export type SettleResult = ({ ok: true } & Settlement) | { ok: false; message: string }

export function settlePayment(total: number, input: PaymentInput): SettleResult {
  if (input.method === 'cash') {
    if (input.received < total) return { ok: false, message: `รับเงินมาไม่พอ ขาดอีก ${baht(total - input.received)} บาท` }
    return { ok: true, cashAmount: total, transferAmount: 0, received: input.received, changeDue: input.received - total }
  }
  if (input.method === 'transfer') {
    return { ok: true, cashAmount: 0, transferAmount: total, received: 0, changeDue: 0 }
  }
  const transfer = input.transferAmount
  if (transfer <= 0 || transfer >= total) return { ok: false, message: 'ยอดโอนต้องมากกว่า 0 และน้อยกว่ายอดที่ต้องชำระ' }
  const cash = total - transfer
  if (input.received < cash) return { ok: false, message: `รับเงินสดมาไม่พอ ขาดอีก ${baht(cash - input.received)} บาท` }
  return { ok: true, cashAmount: cash, transferAmount: transfer, received: input.received, changeDue: input.received - cash }
}
