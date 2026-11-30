import { num, type Db } from '../db/database'
import { badRequest } from '../errors'
import { daysInMonth, localHour } from '../../shared/dates'
import type { ProductSales, ReportPeriod, ReportPoint, ReportSummary } from '../../shared/types'

/** "day" + "2026-11-29", "month" + "2026-11" or "year" + "2026" -> first and last day */
export function periodRange(period: ReportPeriod, value: string): { from: string; to: string } {
  if (period === 'day' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return { from: value, to: value }
  if (period === 'month' && /^\d{4}-\d{2}$/.test(value)) {
    return { from: `${value}-01`, to: `${value}-${String(daysInMonth(value)).padStart(2, '0')}` }
  }
  if (period === 'year' && /^\d{4}$/.test(value)) return { from: `${value}-01-01`, to: `${value}-12-31` }
  throw badRequest('ช่วงเวลาไม่ถูกต้อง')
}

const THAI_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']

/** Empty buckets for the chart: 24 hours, every day of the month, or 12 months */
function emptySeries(period: ReportPeriod, value: string): ReportPoint[] {
  const point = (key: string, label: string): ReportPoint => ({ key, label, revenue: 0, profit: 0, bills: 0 })
  if (period === 'day') return Array.from({ length: 24 }, (_, h) => point(String(h), String(h)))
  if (period === 'month') {
    return Array.from({ length: daysInMonth(value) }, (_, i) => point(`${value}-${String(i + 1).padStart(2, '0')}`, String(i + 1)))
  }
  return THAI_MONTHS.map((label, i) => point(`${value}-${String(i + 1).padStart(2, '0')}`, label))
}

export async function reportSummary(db: Db, period: ReportPeriod, value: string): Promise<ReportSummary> {
  const { sql } = db
  const { from, to } = periodRange(period, value)
  // a new fragment per query: "paid bills in the period" (bills table alias s)
  const paid = () => sql`s.status = 'paid' AND s.sale_date BETWEEN ${from} AND ${to}`

  const [totals] = await sql`
    SELECT count(*) AS bills, coalesce(sum(s.item_count), 0) AS items, coalesce(sum(s.total), 0) AS revenue,
           coalesce(sum(s.discount), 0) AS discount, coalesce(sum(s.cash_amount), 0) AS cash,
           coalesce(sum(s.transfer_amount), 0) AS transfer
    FROM sales s WHERE ${paid()}`
  const [cost] = await sql`
    SELECT coalesce(sum(CAST(i.cost AS BIGINT) * i.qty), 0) AS cost
    FROM sale_items i JOIN sales s ON s.id = i.sale_id WHERE ${paid()}`
  const [voided] = await sql`
    SELECT count(*) AS bills, coalesce(sum(total), 0) AS amount
    FROM sales WHERE status = 'void' AND sale_date BETWEEN ${from} AND ${to}`

  // ---- chart
  const series = emptySeries(period, value)
  const byKey = new Map(series.map((p) => [p.key, p]))
  if (period === 'day') {
    const sales = await sql`
      SELECT s.created_at, s.total, (SELECT coalesce(sum(CAST(i.cost AS BIGINT) * i.qty), 0) FROM sale_items i WHERE i.sale_id = s.id) AS cost
      FROM sales s WHERE ${paid()}`
    for (const s of sales) {
      const point = byKey.get(String(localHour(new Date(s.created_at))))!
      point.bills += 1
      point.revenue += num(s.total)
      point.profit += num(s.total) - num(s.cost)
    }
  } else {
    // "2026-11-29" (per day) or "2026-11" (per month); a constant, not user input
    const key = () => sql.unsafe(period === 'month' ? 'substr(s.sale_date, 1, 10)' : 'substr(s.sale_date, 1, 7)')
    const revenue = await sql`
      SELECT ${key()} AS k, count(*) AS bills, sum(s.total) AS revenue
      FROM sales s WHERE ${paid()} GROUP BY 1`
    const costs = await sql`
      SELECT ${key()} AS k, sum(CAST(i.cost AS BIGINT) * i.qty) AS cost
      FROM sale_items i JOIN sales s ON s.id = i.sale_id WHERE ${paid()} GROUP BY 1`
    for (const r of revenue) {
      const point = byKey.get(r.k)
      if (point) Object.assign(point, { bills: num(r.bills), revenue: num(r.revenue), profit: num(r.revenue) })
    }
    for (const c of costs) {
      const point = byKey.get(c.k)
      if (point) point.profit -= num(c.cost)
    }
  }

  // ---- best and worst sellers (by quantity; line totals are before the bill discount)
  const sold = () => sql`
    SELECT i.product_id, sum(i.qty) AS qty, sum(i.total) AS revenue, sum(i.total - CAST(i.cost AS BIGINT) * i.qty) AS profit
    FROM sale_items i JOIN sales s ON s.id = i.sale_id WHERE ${paid()} GROUP BY i.product_id`
  const best = await sql`
    SELECT x.product_id, coalesce(p.name, (SELECT max(name) FROM sale_items WHERE product_id = x.product_id)) AS name,
           coalesce(p.unit, '') AS unit, p.stock, x.qty, x.revenue, x.profit
    FROM (${sold()}) x LEFT JOIN products p ON p.id = x.product_id
    ORDER BY x.qty DESC, x.revenue DESC LIMIT 10`
  const worst = await sql`
    SELECT p.id AS product_id, p.name, p.unit, p.stock, coalesce(x.qty, 0) AS qty,
           coalesce(x.revenue, 0) AS revenue, coalesce(x.profit, 0) AS profit
    FROM products p LEFT JOIN (${sold()}) x ON x.product_id = p.id
    WHERE p.active = 1 AND substr(p.created_at, 1, 10) <= ${to}
    ORDER BY coalesce(x.qty, 0) ASC, coalesce(x.revenue, 0) ASC, p.name LIMIT 10`

  const [stock] = await sql`
    SELECT coalesce(sum(CASE WHEN stock > 0 THEN CAST(stock AS BIGINT) * cost ELSE 0 END), 0) AS value,
           coalesce(sum(CASE WHEN stock <= min_stock THEN 1 ELSE 0 END), 0) AS low
    FROM products WHERE active = 1`

  const toProductSales = (r: Record<string, any>): ProductSales => ({
    productId: r.product_id ?? null,
    name: r.name ?? '-',
    unit: r.unit ?? '',
    qty: num(r.qty),
    revenue: num(r.revenue),
    profit: num(r.profit),
    stock: r.stock === null || r.stock === undefined ? null : num(r.stock),
  })

  const revenue = num(totals.revenue)
  const bills = num(totals.bills)
  return {
    period,
    from,
    to,
    totals: {
      bills,
      items: num(totals.items),
      revenue,
      discount: num(totals.discount),
      cost: num(cost.cost),
      profit: revenue - num(cost.cost),
      cash: num(totals.cash),
      transfer: num(totals.transfer),
      voidBills: num(voided.bills),
      voidAmount: num(voided.amount),
      averageBill: bills ? Math.round(revenue / bills) : 0,
    },
    series,
    best: best.map(toProductSales),
    worst: worst.map(toProductSales),
    stockValue: num(stock.value),
    lowStock: num(stock.low),
  }
}
