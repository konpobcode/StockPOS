// Staff accounts: what a staff member can and cannot do, checked through real HTTP requests.
import { beforeAll, describe, expect, test } from 'bun:test'
import { app } from '../src/server/app'
import { setSystem, useDb } from '../src/server/context'
import { openLocalDb } from '../src/server/db/database'
import { SystemStore } from '../src/server/db/system'
import { localDate } from '../src/shared/dates'
import type { Account, Product, Sale, SaleSummary } from '../src/shared/types'

const send = (path: string, init: RequestInit = {}) => app.handle(new Request(`http://localhost:3000${path}`, init))
const as = (cookie: string, method = 'GET', body?: unknown): RequestInit => ({
  method,
  headers: { cookie, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
})
const sessionOf = (res: Response) => 'sid=' + /sid=([^;]+)/.exec(res.headers.get('set-cookie') ?? '')![1]

let owner = ''
let staff = ''
let staffId = ''
let ownerId = ''
let product: Product

async function loginStaff(password: string) {
  return send('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'may', password }) })
}

beforeAll(async () => {
  setSystem(await SystemStore.open(':memory:'))
  useDb(await openLocalDb(':memory:'), 'local')
  const setup = await send('/api/auth/setup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'boss', name: 'เจ้าของ', password: 'Boss-password-1' }) })
  owner = sessionOf(setup)
  ownerId = ((await setup.json()) as { user: { id: string } }).user.id
  product = (await (await send('/api/products', as(owner, 'POST', { name: 'น้ำดื่ม', code: 'W1', price: 1000, cost: 600, initialStock: 50 }))).json()) as Product

  const created = await send('/api/users', as(owner, 'POST', { name: 'น้องเมย์', username: 'May', password: 'May-password-1' }))
  expect(created.status).toBe(200)
  staffId = ((await created.json()) as Account).id
  staff = sessionOf(await loginStaff('May-password-1'))
})

describe('staff can sell', () => {
  test('sees products without cost prices, sells, sees and reprints today’s bill', async () => {
    const products = (await (await send('/api/products', as(staff))).json()) as Product[]
    expect(products[0]).toMatchObject({ name: 'น้ำดื่ม', price: 1000, cost: 0 })
    expect(((await (await send('/api/products', as(owner))).json()) as Product[])[0].cost).toBe(600)

    const sold = await send('/api/sales', as(staff, 'POST', { items: [{ productId: product.id, qty: 2 }], discount: 0, method: 'cash', received: 2000, transferAmount: 0 }))
    expect(sold.status).toBe(200)
    const sale = (await sold.json()) as Sale
    expect(sale.cashier).toBe('น้องเมย์')
    expect(sale.items[0].cost).toBe(0)

    expect((await send(`/api/sales/${sale.id}`, as(staff))).status).toBe(200)
    // asking for an old date still returns today's bills only
    const bills = (await (await send('/api/sales?from=2020-01-01&to=2030-12-31', as(staff))).json()) as SaleSummary[]
    expect(bills.every((b) => b.saleDate === localDate())).toBe(true)
    expect((await send('/api/settings', as(staff))).status).toBe(200)
  })

  test('discounts only when the owner allows them', async () => {
    const withDiscount = { items: [{ productId: product.id, qty: 1 }], discount: 100, method: 'transfer', received: 0, transferAmount: 0 }
    expect((await send('/api/sales', as(staff, 'POST', withDiscount))).status).toBe(403)
    expect((await send('/api/settings/pos', as(owner, 'PUT', { allowNegativeStock: false, staffDiscount: true }))).status).toBe(200)
    expect((await send('/api/sales', as(staff, 'POST', withDiscount))).status).toBe(200)
  })
})

describe('staff cannot', () => {
  test('change products, stock, settings, backups, accounts, or see reports', async () => {
    const forbidden: [string, string, unknown?][] = [
      ['POST', '/api/products', { name: 'x', price: 1 }],
      ['PATCH', `/api/products/${product.id}`, { price: 1 }],
      ['DELETE', `/api/products/${product.id}/image`],
      ['POST', '/api/categories', { name: 'x' }],
      ['POST', '/api/stock/receive', { productId: product.id, qty: 1 }],
      ['POST', '/api/stock/adjust', { productId: product.id, stock: 999 }],
      ['GET', '/api/stock/movements'],
      ['GET', `/api/reports/summary?period=day&value=${localDate()}`],
      ['PUT', '/api/settings/shop', { name: 'x', branch: '', address: '', phone: '', taxId: '', footer: '' }],
      ['PUT', '/api/settings/pos', { allowNegativeStock: true, staffDiscount: true }],
      ['GET', '/api/database'],
      ['GET', '/api/backup'],
      ['POST', '/api/backup/export', { password: 'x' }],
      ['GET', '/api/users'],
      ['POST', '/api/users', { name: 'x', username: 'xxx', password: 'Some-password-1' }],
      ['POST', '/api/auth/recovery-code', { password: 'May-password-1' }],
    ]
    for (const [method, path, body] of forbidden) {
      const res = await send(path, as(staff, method, body))
      expect({ request: `${method} ${path}`, status: res.status }).toEqual({ request: `${method} ${path}`, status: 403 })
    }
    // voiding a bill
    const bills = (await (await send(`/api/sales?from=${localDate()}`, as(staff))).json()) as SaleSummary[]
    expect((await send(`/api/sales/${bills[0].id}/void`, as(staff, 'POST', { reason: 'x' }))).status).toBe(403)
  })
})

describe('the owner manages staff', () => {
  test('usernames are unique; owner accounts cannot be changed from the staff list', async () => {
    expect((await send('/api/users', as(owner, 'POST', { name: 'ซ้ำ', username: 'may', password: 'Other-password-1' }))).status).toBe(409)
    expect((await send(`/api/users/${ownerId}/active`, as(owner, 'POST', { active: false }))).status).toBe(403)
    expect((await send(`/api/users/${ownerId}`, as(owner, 'DELETE'))).status).toBe(403)
  })

  test('switching a staff account off logs it out at once and blocks login', async () => {
    expect((await send(`/api/users/${staffId}/active`, as(owner, 'POST', { active: false }))).status).toBe(200)
    expect((await send('/api/products', as(staff))).status).toBe(401)
    const login = await loginStaff('May-password-1')
    expect(login.status).toBe(403)
    expect(((await login.json()) as { message: string }).message).toContain('ปิดใช้งาน')
    expect((await send(`/api/users/${staffId}/active`, as(owner, 'POST', { active: true }))).status).toBe(200)
  })

  test('new password from the owner replaces the old one', async () => {
    expect((await send(`/api/users/${staffId}/password`, as(owner, 'POST', { password: 'Brand-new-pass-2' }))).status).toBe(200)
    expect((await loginStaff('May-password-1')).status).toBe(401)
    expect((await loginStaff('Brand-new-pass-2')).status).toBe(200)
  })

  test('deleting a staff account keeps the bills it made', async () => {
    expect((await send(`/api/users/${staffId}`, as(owner, 'DELETE'))).status).toBe(200)
    expect((await loginStaff('Brand-new-pass-2')).status).toBe(401)
    const bills = (await (await send(`/api/sales?from=${localDate()}`, as(owner))).json()) as SaleSummary[]
    expect(bills.some((b) => b.cashier === 'น้องเมย์')).toBe(true)
  })
})
