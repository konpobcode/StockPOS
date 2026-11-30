import { Elysia, t } from 'elysia'
import { db } from '../context'
import { adjustStock, listMovements, receiveStock } from '../services/stock'
import { createSale, getSale, listSales, voidSale } from '../services/sales'
import { reportSummary } from '../services/reports'
import { AppError } from '../errors'
import { localDate } from '../../shared/dates'
import type { Sale, UserInfo } from '../../shared/types'
import { guard } from './guard'

/** staff see bills without cost prices */
const saleFor = (user: UserInfo, sale: Sale): Sale => (user.role === 'owner' ? sale : { ...sale, items: sale.items.map((item) => ({ ...item, cost: 0 })) })

const DAY = '^\\d{4}-\\d{2}-\\d{2}$'
const amount = t.Integer({ minimum: 0, maximum: 1_000_000_000 })
const id = t.String({ maxLength: 64 })
const note = t.Optional(t.Union([t.String({ maxLength: 200 }), t.Null()]))

export const saleRoutes = new Elysia({ prefix: '/api' })
  .use(guard)
  .guard({ auth: true }, (app) =>
    app
      // ---------------------------------------------------------------- selling
      .post('/sales', async ({ body, user }) => saleFor(user, await createSale(db(), body, user.name, user.role)), {
        body: t.Object({
          items: t.Array(t.Object({ productId: id, qty: t.Integer({ minimum: 1, maximum: 100_000 }) }), { minItems: 1, maxItems: 500 }),
          discount: amount,
          method: t.Union([t.Literal('cash'), t.Literal('transfer'), t.Literal('mixed')]),
          received: amount,
          transferAmount: amount,
        }),
      })
      .get(
        '/sales',
        ({ query, user }) => {
          // staff see today's bills only (to reprint one for a customer)
          const today = localDate()
          const range = user.role === 'owner' ? { from: query.from, to: query.to ?? query.from } : { from: today, to: today }
          return listSales(db(), { ...range, q: query.q, status: query.status })
        },
        {
        query: t.Object({
          from: t.String({ pattern: DAY }),
          to: t.Optional(t.String({ pattern: DAY })),
          q: t.Optional(t.String({ maxLength: 30 })),
          status: t.Optional(t.Union([t.Literal('paid'), t.Literal('void')])),
        }),
        },
      )
      .get('/sales/:id', async ({ params, user }) => {
        const sale = await getSale(db(), params.id)
        if (user.role !== 'owner' && sale.saleDate !== localDate()) throw new AppError(403, 'พนักงานดูได้เฉพาะบิลของวันนี้')
        return saleFor(user, sale)
      })
      .post('/sales/:id/void', ({ params, body, user }) => voidSale(db(), params.id, body.reason.trim(), user.name), {
        owner: true,
        body: t.Object({ reason: t.String({ minLength: 1, maxLength: 200 }) }),
      })
      // ---------------------------------------------------------------- stock
      .post('/stock/receive', ({ body, user }) => receiveStock(db(), body, user.name), {
        owner: true,
        body: t.Object({
          productId: id,
          qty: t.Integer({ minimum: 1, maximum: 1_000_000 }),
          unitCost: t.Optional(t.Union([t.Integer({ minimum: 0, maximum: 100_000_000 }), t.Null()])),
          note,
        }),
      })
      .post('/stock/adjust', ({ body, user }) => adjustStock(db(), body, user.name), {
        owner: true,
        body: t.Object({ productId: id, stock: t.Integer({ minimum: -1_000_000, maximum: 1_000_000 }), note }),
      })
      .get('/stock/movements', ({ query }) => listMovements(db(), query), {
        owner: true,
        query: t.Object({ productId: t.Optional(id), limit: t.Optional(t.Numeric({ minimum: 1, maximum: 1000 })) }),
      })
      // ---------------------------------------------------------------- reports
      .get('/reports/summary', ({ query }) => reportSummary(db(), query.period, query.value), {
        owner: true,
        query: t.Object({
          period: t.Union([t.Literal('day'), t.Literal('month'), t.Literal('year')]),
          value: t.String({ maxLength: 10 }),
        }),
      }),
  )
