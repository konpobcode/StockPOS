import { num, type Db } from '../db/database'
import { AppError, badRequest, notFound } from '../errors'
import { localDate } from '../../shared/dates'
import { settlePayment, type PaymentInput } from '../../shared/payment'
import type { Role, Sale, SaleItem, SaleSummary } from '../../shared/types'
import { getSettings } from './settings'
import { movementRow } from './stock'

export interface SaleInput extends PaymentInput {
  items: { productId: string; qty: number }[]
  discount: number
}

type Row = Record<string, any>

function toSaleSummary(row: Row): SaleSummary {
  return {
    id: row.id,
    billNo: row.bill_no,
    saleDate: row.sale_date,
    createdAt: row.created_at,
    subtotal: num(row.subtotal),
    discount: num(row.discount),
    total: num(row.total),
    cashAmount: num(row.cash_amount),
    transferAmount: num(row.transfer_amount),
    received: num(row.received),
    changeDue: num(row.change_due),
    method: row.method,
    itemCount: num(row.item_count),
    status: row.status,
    voidReason: row.void_reason ?? null,
    voidedAt: row.voided_at ?? null,
    cashier: row.cashier ?? null,
  }
}

const toSaleItem = (row: Row): SaleItem => ({
  id: row.id,
  productId: row.product_id ?? null,
  code: row.code ?? null,
  name: row.name,
  unit: row.unit,
  price: num(row.price),
  cost: num(row.cost),
  qty: num(row.qty),
  total: num(row.total),
})

/**
 * Saves a bill in one transaction: prices come from the database (never from the browser),
 * stock is taken out, and every product gets a line in the stock history.
 */
export async function createSale(db: Db, input: SaleInput, cashier: string, role: Role = 'owner'): Promise<Sale> {
  const wanted = new Map<string, number>()
  for (const item of input.items) wanted.set(item.productId, (wanted.get(item.productId) ?? 0) + item.qty)
  if (wanted.size === 0) throw badRequest('ยังไม่มีสินค้าในบิล')

  const { pos } = await getSettings(db)
  if (role !== 'owner' && input.discount > 0 && !pos.staffDiscount) {
    throw new AppError(403, 'พนักงานให้ส่วนลดไม่ได้ (เจ้าของร้านเปิดได้ที่ ตั้งค่า > การขายและใบเสร็จ)')
  }
  const id = Bun.randomUUIDv7()

  await db.sql.begin(async (tx) => {
    const products = await tx`SELECT id, code, name, unit, price, cost, stock, active FROM products WHERE id IN ${tx([...wanted.keys()])}`
    const byId = new Map<string, Row>(products.map((p: Row) => [p.id, p] as const))
    const lines = [...wanted].map(([productId, qty]) => {
      const product = byId.get(productId)
      if (!product || num(product.active) !== 1) throw badRequest('มีสินค้าที่ถูกลบไปแล้วอยู่ในบิล กรุณาเอาออกก่อน')
      if (!pos.allowNegativeStock && num(product.stock) < qty) {
        throw new AppError(409, `"${product.name}" เหลือในสต็อกเพียง ${num(product.stock)} ${product.unit}`)
      }
      const price = num(product.price)
      return { productId, code: product.code ?? null, name: product.name, unit: product.unit, price, cost: num(product.cost), qty, total: price * qty }
    })

    const subtotal = lines.reduce((sum, line) => sum + line.total, 0)
    if (input.discount > subtotal) throw badRequest('ส่วนลดมากกว่ายอดรวม')
    const total = subtotal - input.discount
    const payment = settlePayment(total, input)
    if (!payment.ok) throw badRequest(payment.message)

    const now = new Date()
    const saleDate = localDate(now)
    // running number per day: 261129-0001, 261129-0002, ...
    const [counter] = await tx`
      INSERT INTO counters (name, value) VALUES (${'bill:' + saleDate}, 1)
      ON CONFLICT (name) DO UPDATE SET value = counters.value + 1
      RETURNING value`
    const billNo = `${saleDate.slice(2).replaceAll('-', '')}-${String(num(counter.value)).padStart(4, '0')}`

    await tx`INSERT INTO sales ${tx({
      id,
      bill_no: billNo,
      sale_date: saleDate,
      created_at: now.toISOString(),
      subtotal,
      discount: input.discount,
      total,
      cash_amount: payment.cashAmount,
      transfer_amount: payment.transferAmount,
      received: payment.received,
      change_due: payment.changeDue,
      method: input.method,
      item_count: lines.reduce((sum, line) => sum + line.qty, 0),
      status: 'paid',
      void_reason: null,
      voided_at: null,
      cashier,
    })}`
    await tx`INSERT INTO sale_items ${tx(
      lines.map((line) => ({
        id: Bun.randomUUIDv7(),
        sale_id: id,
        product_id: line.productId,
        code: line.code,
        name: line.name,
        unit: line.unit,
        price: line.price,
        cost: line.cost,
        qty: line.qty,
        total: line.total,
      })),
    )}`

    for (const line of lines) {
      // the condition makes the check and the update one step, so two tills can't oversell
      const [updated] = await tx`
        UPDATE products SET stock = stock - ${line.qty}, updated_at = ${now.toISOString()}
        WHERE id = ${line.productId} AND (${pos.allowNegativeStock ? 1 : 0} = 1 OR stock >= ${line.qty})
        RETURNING stock`
      if (!updated) throw new AppError(409, `"${line.name}" ในสต็อกไม่พอแล้ว`)
      await tx`INSERT INTO stock_movements ${tx(
        movementRow({ productId: line.productId, type: 'sale', qty: -line.qty, balance: num(updated.stock), unitCost: line.cost, note: `บิล ${billNo}`, refId: id, by: cashier }),
      )}`
    }
  })

  return getSale(db, id)
}

export async function getSale(db: Db, id: string): Promise<Sale> {
  const [row] = await db.sql`SELECT * FROM sales WHERE id = ${id}`
  if (!row) throw notFound('ไม่พบบิลนี้')
  const items = await db.sql`SELECT * FROM sale_items WHERE sale_id = ${id} ORDER BY id`
  return { ...toSaleSummary(row), items: items.map(toSaleItem) }
}

export async function listSales(
  db: Db,
  options: { from: string; to: string; q?: string; status?: 'paid' | 'void' },
): Promise<SaleSummary[]> {
  const { sql } = db
  const term = options.q?.trim()
  const rows = await sql`
    SELECT * FROM sales
    WHERE sale_date BETWEEN ${options.from} AND ${options.to}
    ${options.status ? sql`AND status = ${options.status}` : sql``}
    ${term ? sql`AND bill_no LIKE ${'%' + term.replace(/[\\%_]/g, '') + '%'}` : sql``}
    ORDER BY created_at DESC
    LIMIT 1000`
  return rows.map(toSaleSummary)
}

/** Cancels a bill and puts its goods back into stock. The bill stays in the history as "void". */
export async function voidSale(db: Db, id: string, reason: string, by: string): Promise<Sale> {
  const now = new Date().toISOString()
  await db.sql.begin(async (tx) => {
    const [sale] = await tx`
      UPDATE sales SET status = 'void', void_reason = ${reason}, voided_at = ${now}
      WHERE id = ${id} AND status = 'paid' RETURNING bill_no`
    if (!sale) {
      const [existing] = await tx`SELECT status FROM sales WHERE id = ${id}`
      throw existing ? badRequest('บิลนี้ถูกยกเลิกไปแล้ว') : notFound('ไม่พบบิลนี้')
    }
    const items = await tx`SELECT product_id, qty, cost FROM sale_items WHERE sale_id = ${id}`
    for (const item of items) {
      if (!item.product_id) continue
      const [product] = await tx`
        UPDATE products SET stock = stock + ${num(item.qty)}, updated_at = ${now}
        WHERE id = ${item.product_id} RETURNING stock`
      if (!product) continue
      await tx`INSERT INTO stock_movements ${tx(
        movementRow({ productId: item.product_id, type: 'void', qty: num(item.qty), balance: num(product.stock), unitCost: num(item.cost), note: `ยกเลิกบิล ${sale.bill_no}`, refId: id, by }),
      )}`
    }
  })
  return getSale(db, id)
}
