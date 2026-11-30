import { num, type Db } from '../db/database'
import { badRequest, notFound } from '../errors'
import type { MovementType, Product, StockMovement } from '../../shared/types'
import { getProduct } from './products'

/** One line in the stock history. Every stock change writes one, so the history always adds up. */
export function movementRow(m: {
  productId: string
  type: MovementType
  qty: number
  balance: number
  unitCost?: number | null
  note?: string | null
  refId?: string | null
  by?: string | null
}) {
  return {
    id: Bun.randomUUIDv7(),
    product_id: m.productId,
    type: m.type,
    qty: m.qty,
    balance: m.balance,
    unit_cost: m.unitCost ?? null,
    note: m.note ?? null,
    ref_id: m.refId ?? null,
    created_by: m.by ?? null,
    created_at: new Date().toISOString(),
  }
}

/** Goods arrive from a supplier. With a unit cost, the product cost becomes the moving average. */
export async function receiveStock(
  db: Db,
  input: { productId: string; qty: number; unitCost?: number | null; note?: string | null },
  by: string,
): Promise<Product> {
  if (input.qty <= 0) throw badRequest('จำนวนที่รับเข้าต้องมากกว่า 0')
  await db.sql.begin(async (tx) => {
    const [product] = await tx`SELECT stock, cost FROM products WHERE id = ${input.productId}`
    if (!product) throw notFound('ไม่พบสินค้า')
    const oldStock = num(product.stock)
    const oldCost = num(product.cost)
    const unitCost = input.unitCost ?? null
    const newCost =
      unitCost === null ? oldCost : oldStock > 0 ? Math.round((oldStock * oldCost + input.qty * unitCost) / (oldStock + input.qty)) : unitCost
    const [row] = await tx`
      UPDATE products SET stock = stock + ${input.qty}, cost = ${newCost}, updated_at = ${new Date().toISOString()}
      WHERE id = ${input.productId} RETURNING stock`
    await tx`INSERT INTO stock_movements ${tx(
      movementRow({ productId: input.productId, type: 'receive', qty: input.qty, balance: num(row.stock), unitCost: unitCost ?? oldCost, note: input.note, by }),
    )}`
  })
  return getProduct(db, input.productId)
}

/** Stock count: set the stock to what was actually counted on the shelf. */
export async function adjustStock(db: Db, input: { productId: string; stock: number; note?: string | null }, by: string): Promise<Product> {
  await db.sql.begin(async (tx) => {
    const [product] = await tx`SELECT stock, cost FROM products WHERE id = ${input.productId}`
    if (!product) throw notFound('ไม่พบสินค้า')
    const diff = input.stock - num(product.stock)
    if (diff === 0) return
    await tx`UPDATE products SET stock = ${input.stock}, updated_at = ${new Date().toISOString()} WHERE id = ${input.productId}`
    await tx`INSERT INTO stock_movements ${tx(
      movementRow({ productId: input.productId, type: 'adjust', qty: diff, balance: input.stock, unitCost: num(product.cost), note: input.note, by }),
    )}`
  })
  return getProduct(db, input.productId)
}

export async function listMovements(db: Db, options: { productId?: string; limit?: number } = {}): Promise<StockMovement[]> {
  const { sql } = db
  const rows = await sql`
    SELECT m.*, p.name AS product_name FROM stock_movements m JOIN products p ON p.id = m.product_id
    ${options.productId ? sql`WHERE m.product_id = ${options.productId}` : sql``}
    ORDER BY m.created_at DESC, m.id DESC
    LIMIT ${options.limit ?? 200}`
  return rows.map((row: Record<string, any>) => ({
    id: row.id,
    productId: row.product_id,
    productName: row.product_name,
    type: row.type,
    qty: num(row.qty),
    balance: num(row.balance),
    unitCost: row.unit_cost === null ? null : num(row.unit_cost),
    note: row.note,
    refId: row.ref_id,
    createdBy: row.created_by,
    createdAt: row.created_at,
  }))
}
