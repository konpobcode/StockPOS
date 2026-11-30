import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import type { Db } from '../src/server/db/database'
import { AppError } from '../src/server/errors'
import { createCategory, createProduct, findByCode, getProductImage, listProducts, setProductImage, updateProduct } from '../src/server/services/products'
import { adjustStock, listMovements, receiveStock } from '../src/server/services/stock'
import { createSale, listSales, voidSale } from '../src/server/services/sales'
import { reportSummary } from '../src/server/services/reports'
import { getSettings, saveSettings } from '../src/server/services/settings'
import { localDate } from '../src/shared/dates'
import { closeDb, freshDb } from './helpers'

let db: Db
beforeEach(async () => {
  db = await freshDb()
})
afterEach(async () => {
  await closeDb(db)
})

const by = 'tester'
const today = localDate()

async function seed() {
  const drinks = await createCategory(db, 'เครื่องดื่ม')
  const water = await createProduct(db, { name: 'น้ำดื่ม 600ml', code: '8850999320014', categoryId: drinks.id, unit: 'ขวด', price: 1000, cost: 600, initialStock: 50, minStock: 10 }, by)
  const coffee = await createProduct(db, { name: 'กาแฟกระป๋อง', code: 'C-01', categoryId: drinks.id, unit: 'กระป๋อง', price: 2500, cost: 1500, initialStock: 5, minStock: 6 }, by)
  const snack = await createProduct(db, { name: 'ขนม 50% off', code: 'S_01', price: 2000, cost: 1200, initialStock: 0 }, by)
  return { drinks, water, coffee, snack }
}

const rejects = async (promise: Promise<unknown>, status: number) => {
  const err = await promise.then(
    () => null,
    (e) => e,
  )
  expect(err).toBeInstanceOf(AppError)
  expect((err as AppError).status).toBe(status)
}

test('runs on the database chosen for this test run', () => {
  expect(db.dialect).toBe(process.env.PG_TEST_URL ? 'postgres' : 'sqlite')
})

describe('products', () => {
  test('create, find by code, search (with % and _ in the text)', async () => {
    const { water } = await seed()
    expect((await findByCode(db, ' 8850999320014 '))?.id).toBe(water.id)
    expect(await findByCode(db, 'nope')).toBeNull()
    expect((await listProducts(db, { q: 'กาแฟ' })).map((p) => p.code)).toEqual(['C-01'])
    expect((await listProducts(db, { q: '50%' })).map((p) => p.code)).toEqual(['S_01'])
    expect((await listProducts(db, { q: 's_0' })).map((p) => p.code)).toEqual(['S_01'])
    expect((await listProducts(db, { status: 'low' })).map((p) => p.code).sort()).toEqual(['C-01', 'S_01'])
  })

  test('codes must be unique; editing keeps stock untouched', async () => {
    const { water, coffee } = await seed()
    await rejects(createProduct(db, { name: 'ซ้ำ', code: '8850999320014', price: 100 }, by), 409)
    await rejects(updateProduct(db, coffee.id, { code: '8850999320014' }), 409)
    const edited = await updateProduct(db, water.id, { name: 'น้ำดื่ม 1.5L', price: 1500, active: false })
    expect(edited).toMatchObject({ name: 'น้ำดื่ม 1.5L', price: 1500, stock: 50, active: false })
    expect((await listProducts(db)).some((p) => p.id === water.id)).toBe(false)
    expect((await listProducts(db, { status: 'inactive' })).map((p) => p.id)).toEqual([water.id])
  })

  test('pictures: real image bytes only, version increases', async () => {
    const { water } = await seed()
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])
    const withImage = await setProductImage(db, water.id, png)
    expect(withImage.imageVersion).toBe(1)
    const stored = await getProductImage(db, water.id)
    expect(stored?.type).toBe('image/png')
    expect([...stored!.bytes]).toEqual([...png])
    await rejects(setProductImage(db, water.id, new TextEncoder().encode('<svg onload=alert(1)>')), 400)
  })
})

describe('stock', () => {
  test('receive uses moving average cost; adjust records the difference', async () => {
    const { coffee } = await seed()
    const received = await receiveStock(db, { productId: coffee.id, qty: 15, unitCost: 1700, note: 'ร้านส่ง' }, by)
    expect(received.stock).toBe(20)
    expect(received.cost).toBe(1650) // (5*1500 + 15*1700) / 20
    const counted = await adjustStock(db, { productId: coffee.id, stock: 18, note: 'นับจริง' }, by)
    expect(counted.stock).toBe(18)
    const history = await listMovements(db, { productId: coffee.id })
    expect(history.map((m) => [m.type, m.qty, m.balance])).toEqual([
      ['adjust', -2, 18],
      ['receive', 15, 20],
      ['initial', 5, 5],
    ])
  })
})

describe('sales', () => {
  test('cash sale: change, stock out, history, running bill number', async () => {
    const { water, coffee } = await seed()
    const sale = await createSale(
      db,
      { items: [{ productId: water.id, qty: 2 }, { productId: coffee.id, qty: 1 }, { productId: water.id, qty: 1 }], discount: 500, method: 'cash', received: 10000, transferAmount: 0 },
      by,
    )
    expect(sale).toMatchObject({ subtotal: 5500, discount: 500, total: 5000, cashAmount: 5000, transferAmount: 0, received: 10000, changeDue: 5000, itemCount: 4, status: 'paid' })
    expect(sale.items.map((i) => [i.name, i.qty, i.total])).toEqual([
      ['น้ำดื่ม 600ml', 3, 3000],
      ['กาแฟกระป๋อง', 1, 2500],
    ])
    expect(sale.billNo).toBe(`${today.slice(2).replaceAll('-', '')}-0001`)
    const second = await createSale(db, { items: [{ productId: water.id, qty: 1 }], discount: 0, method: 'transfer', received: 0, transferAmount: 0 }, by)
    expect(second.billNo.endsWith('-0002')).toBe(true)
    expect(second).toMatchObject({ cashAmount: 0, transferAmount: 1000, changeDue: 0 })
    const [w] = await listProducts(db, { q: 'น้ำดื่ม' })
    expect(w.stock).toBe(46)
    const moves = await listMovements(db, { productId: water.id })
    expect(moves[0]).toMatchObject({ type: 'sale', qty: -1, balance: 46 })
  })

  test('mixed payment splits cash and transfer', async () => {
    const { coffee } = await seed()
    const sale = await createSale(db, { items: [{ productId: coffee.id, qty: 2 }], discount: 0, method: 'mixed', transferAmount: 3000, received: 2100 }, by)
    expect(sale).toMatchObject({ total: 5000, transferAmount: 3000, cashAmount: 2000, received: 2100, changeDue: 100, method: 'mixed' })
  })

  test('rejects: not enough stock, not enough cash, discount too big', async () => {
    const { coffee, snack } = await seed()
    await rejects(createSale(db, { items: [{ productId: snack.id, qty: 1 }], discount: 0, method: 'transfer', received: 0, transferAmount: 0 }, by), 409)
    await rejects(createSale(db, { items: [{ productId: coffee.id, qty: 1 }], discount: 0, method: 'cash', received: 2000, transferAmount: 0 }, by), 400)
    await rejects(createSale(db, { items: [{ productId: coffee.id, qty: 1 }], discount: 9999, method: 'transfer', received: 0, transferAmount: 0 }, by), 400)
    await rejects(createSale(db, { items: [{ productId: coffee.id, qty: 1 }], discount: 0, method: 'mixed', received: 0, transferAmount: 2500 }, by), 400)
    // nothing was saved by the failed attempts
    expect(await listSales(db, { from: today, to: today })).toHaveLength(0)
    const [c] = await listProducts(db, { q: 'กาแฟ' })
    expect(c.stock).toBe(5)
  })

  test('selling below zero works only when the shop allows it', async () => {
    const { snack } = await seed()
    await saveSettings(db, 'pos', { allowNegativeStock: true, staffDiscount: false })
    const sale = await createSale(db, { items: [{ productId: snack.id, qty: 2 }], discount: 0, method: 'transfer', received: 0, transferAmount: 0 }, by)
    expect(sale.total).toBe(4000)
    const [s] = await listProducts(db, { q: 'ขนม' })
    expect(s.stock).toBe(-2)
  })

  test('void puts stock back once', async () => {
    const { water } = await seed()
    const sale = await createSale(db, { items: [{ productId: water.id, qty: 5 }], discount: 0, method: 'cash', received: 5000, transferAmount: 0 }, by)
    const voided = await voidSale(db, sale.id, 'ลูกค้าเปลี่ยนใจ', by)
    expect(voided).toMatchObject({ status: 'void', voidReason: 'ลูกค้าเปลี่ยนใจ' })
    await rejects(voidSale(db, sale.id, 'อีกครั้ง', by), 400)
    const [w] = await listProducts(db, { q: 'น้ำดื่ม' })
    expect(w.stock).toBe(50)
  })
})

describe('reports', () => {
  test('totals, profit, best and worst sellers; void bills excluded', async () => {
    const { water, coffee } = await seed()
    await createSale(db, { items: [{ productId: water.id, qty: 10 }], discount: 0, method: 'cash', received: 10000, transferAmount: 0 }, by)
    await createSale(db, { items: [{ productId: coffee.id, qty: 2 }], discount: 1000, method: 'transfer', received: 0, transferAmount: 0 }, by)
    const cancelled = await createSale(db, { items: [{ productId: coffee.id, qty: 1 }], discount: 0, method: 'cash', received: 2500, transferAmount: 0 }, by)
    await voidSale(db, cancelled.id, 'ทดสอบ', by)

    for (const [period, value] of [['day', today], ['month', today.slice(0, 7)], ['year', today.slice(0, 4)]] as const) {
      const r = await reportSummary(db, period, value)
      expect(r.totals).toMatchObject({ bills: 2, items: 12, revenue: 14000, discount: 1000, cost: 9000, profit: 5000, cash: 10000, transfer: 4000, voidBills: 1, voidAmount: 2500, averageBill: 7000 })
      expect(r.series.reduce((sum, p) => sum + p.revenue, 0)).toBe(14000)
      expect(r.series.reduce((sum, p) => sum + p.profit, 0)).toBe(5000)
      expect(r.best.map((p) => [p.name, p.qty])).toEqual([
        ['น้ำดื่ม 600ml', 10],
        ['กาแฟกระป๋อง', 2],
      ])
      expect(r.worst[0]).toMatchObject({ name: 'ขนม 50% off', qty: 0 })
    }
    const r = await reportSummary(db, 'year', today.slice(0, 4))
    expect(r.series).toHaveLength(12)
    expect(r.stockValue).toBe(40 * 600 + 3 * 1500)
  })
})

describe('settings', () => {
  test('defaults, saving one section, ignoring unknown fields', async () => {
    expect((await getSettings(db)).receipt.size).toBe('80mm')
    await saveSettings(db, 'shop', { name: 'ร้านป้าแดง', branch: '', address: '1 ถ.สุขุมวิท', phone: '081', taxId: '', footer: 'ขอบคุณค่ะ', evil: 1 } as never)
    const settings = await getSettings(db)
    expect(settings.shop.name).toBe('ร้านป้าแดง')
    expect('evil' in settings.shop).toBe(false)
  })
})
