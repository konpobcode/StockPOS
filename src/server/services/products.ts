import { num, type Db } from '../db/database'
import { AppError, badRequest, notFound } from '../errors'
import type { Category, Product } from '../../shared/types'
import { movementRow } from './stock'

// every column except the picture itself (pictures are loaded one by one through /image)
const COLUMNS = 'id, code, name, category_id, unit, price, cost, stock, min_stock, image_type, image_version, active, created_at, updated_at'

type Row = Record<string, any>

export function toProduct(row: Row): Product {
  return {
    id: row.id,
    code: row.code ?? null,
    name: row.name,
    categoryId: row.category_id ?? null,
    unit: row.unit,
    price: num(row.price),
    cost: num(row.cost),
    stock: num(row.stock),
    minStock: num(row.min_stock),
    active: num(row.active) === 1,
    imageVersion: row.image_type ? num(row.image_version) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export interface ProductInput {
  name: string
  code?: string | null
  categoryId?: string | null
  unit?: string
  price: number
  cost?: number
  minStock?: number
  active?: boolean
}

const cleanCode = (code?: string | null) => code?.trim() || null

/** escapes % and _ so a search for "50%" means the text 50% */
const likePattern = (text: string) => '%' + text.toLowerCase().replace(/[\\%_]/g, (c) => '\\' + c) + '%'

function isUniqueViolation(err: unknown) {
  const text = `${(err as { code?: string })?.code ?? ''} ${(err as Error)?.message ?? ''}`
  return /unique|23505/i.test(text)
}

export async function listProducts(db: Db, options: { q?: string; categoryId?: string; status?: 'active' | 'inactive' | 'low' | 'all' } = {}): Promise<Product[]> {
  const { sql } = db
  const term = options.q?.trim()
  const status = options.status ?? 'active'
  const rows = await sql`
    SELECT ${sql.unsafe(COLUMNS)} FROM products
    WHERE ${status === 'all' ? sql`1 = 1` : status === 'inactive' ? sql`active = 0` : sql`active = 1`}
    ${status === 'low' ? sql`AND stock <= min_stock` : sql``}
    ${options.categoryId ? sql`AND category_id = ${options.categoryId}` : sql``}
    ${term ? sql`AND (lower(name) LIKE ${likePattern(term)} ESCAPE '\\' OR lower(code) LIKE ${likePattern(term)} ESCAPE '\\')` : sql``}
    ORDER BY name
    LIMIT 2000`
  return rows.map(toProduct)
}

export async function getProduct(db: Db, id: string): Promise<Product> {
  const [row] = await db.sql`SELECT ${db.sql.unsafe(COLUMNS)} FROM products WHERE id = ${id}`
  if (!row) throw notFound('ไม่พบสินค้า')
  return toProduct(row)
}

/** exact match on the barcode / code, used by the scanner and the code box */
export async function findByCode(db: Db, code: string): Promise<Product | null> {
  const clean = code.trim()
  if (!clean) return null
  const [row] = await db.sql`SELECT ${db.sql.unsafe(COLUMNS)} FROM products WHERE code = ${clean} AND active = 1`
  return row ? toProduct(row) : null
}

async function assertCodeFree(db: Db, code: string | null, exceptId?: string) {
  if (!code) return
  const [row] = await db.sql`SELECT id, name FROM products WHERE code = ${code}`
  if (row && row.id !== exceptId) throw new AppError(409, `รหัส ${code} ซ้ำกับสินค้า "${row.name}"`)
}

async function assertCategory(db: Db, categoryId: string | null) {
  if (!categoryId) return
  const [row] = await db.sql`SELECT id FROM categories WHERE id = ${categoryId}`
  if (!row) throw badRequest('ไม่พบหมวดหมู่ที่เลือก')
}

export async function createProduct(db: Db, input: ProductInput & { initialStock?: number }, by: string): Promise<Product> {
  const code = cleanCode(input.code)
  const categoryId = input.categoryId || null
  await assertCodeFree(db, code)
  await assertCategory(db, categoryId)
  const id = Bun.randomUUIDv7()
  const now = new Date().toISOString()
  const stock = input.initialStock ?? 0
  try {
    await db.sql.begin(async (tx) => {
      await tx`INSERT INTO products ${tx({
        id,
        code,
        name: input.name.trim(),
        category_id: categoryId,
        unit: input.unit?.trim() || 'ชิ้น',
        price: input.price,
        cost: input.cost ?? 0,
        stock,
        min_stock: input.minStock ?? 0,
        image: null,
        image_type: null,
        image_version: 0,
        active: input.active === false ? 0 : 1,
        created_at: now,
        updated_at: now,
      })}`
      if (stock !== 0) {
        await tx`INSERT INTO stock_movements ${tx(movementRow({ productId: id, type: 'initial', qty: stock, balance: stock, unitCost: input.cost ?? 0, note: 'ยอดยกมา', by }))}`
      }
    })
  } catch (err) {
    if (isUniqueViolation(err)) throw new AppError(409, `รหัส ${code} ซ้ำกับสินค้าอื่น`)
    throw err
  }
  return getProduct(db, id)
}

/** Edits product details. Stock is never changed here: use receive / adjust so every change is recorded. */
export async function updateProduct(db: Db, id: string, input: Partial<ProductInput>): Promise<Product> {
  const current = await getProduct(db, id)
  const code = input.code !== undefined ? cleanCode(input.code) : current.code
  const categoryId = input.categoryId !== undefined ? input.categoryId || null : current.categoryId
  if (code !== current.code) await assertCodeFree(db, code, id)
  if (categoryId !== current.categoryId) await assertCategory(db, categoryId)
  const changes = {
    code,
    name: input.name?.trim() || current.name,
    category_id: categoryId,
    unit: input.unit?.trim() || current.unit,
    price: input.price ?? current.price,
    cost: input.cost ?? current.cost,
    min_stock: input.minStock ?? current.minStock,
    active: (input.active ?? current.active) ? 1 : 0,
    updated_at: new Date().toISOString(),
  }
  try {
    await db.sql`UPDATE products SET ${db.sql(changes)} WHERE id = ${id}`
  } catch (err) {
    if (isUniqueViolation(err)) throw new AppError(409, `รหัส ${code} ซ้ำกับสินค้าอื่น`)
    throw err
  }
  return getProduct(db, id)
}

const MAX_IMAGE_BYTES = 2 * 1024 * 1024

/** Reads the file signature instead of trusting the file name or the browser. */
export function sniffImageType(bytes: Uint8Array): string | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to))
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes[0] === 0x89 && ascii(1, 4) === 'PNG') return 'image/png'
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp'
  return null
}

export async function setProductImage(db: Db, id: string, bytes: Uint8Array): Promise<Product> {
  if (bytes.length > MAX_IMAGE_BYTES) throw badRequest('รูปใหญ่เกิน 2 MB')
  const type = sniffImageType(bytes)
  if (!type) throw badRequest('รองรับเฉพาะรูป JPG, PNG หรือ WebP')
  await getProduct(db, id)
  await db.sql`
    UPDATE products SET image = ${bytes}, image_type = ${type}, image_version = image_version + 1, updated_at = ${new Date().toISOString()}
    WHERE id = ${id}`
  return getProduct(db, id)
}

export async function removeProductImage(db: Db, id: string): Promise<Product> {
  await db.sql`UPDATE products SET image = NULL, image_type = NULL, updated_at = ${new Date().toISOString()} WHERE id = ${id}`
  return getProduct(db, id)
}

export async function getProductImage(db: Db, id: string): Promise<{ bytes: Uint8Array<ArrayBuffer>; type: string } | null> {
  const [row] = await db.sql`SELECT image, image_type FROM products WHERE id = ${id}`
  if (!row?.image || !row.image_type) return null
  return { bytes: new Uint8Array(row.image), type: row.image_type }
}

// ------------------------------------------------------------------ categories

const toCategory = (row: Row): Category => ({ id: row.id, name: row.name, sort: num(row.sort) })

export async function listCategories(db: Db): Promise<Category[]> {
  const rows = await db.sql`SELECT id, name, sort FROM categories ORDER BY sort, name`
  return rows.map(toCategory)
}

async function assertCategoryNameFree(db: Db, name: string, exceptId?: string) {
  const [row] = await db.sql`SELECT id FROM categories WHERE lower(name) = ${name.toLowerCase()}`
  if (row && row.id !== exceptId) throw new AppError(409, `มีหมวดหมู่ "${name}" อยู่แล้ว`)
}

export async function createCategory(db: Db, name: string): Promise<Category> {
  const clean = name.trim()
  await assertCategoryNameFree(db, clean)
  const [last] = await db.sql`SELECT coalesce(max(sort), 0) AS sort FROM categories`
  const category = { id: Bun.randomUUIDv7(), name: clean, sort: num(last.sort) + 1 }
  await db.sql`INSERT INTO categories ${db.sql({ ...category, created_at: new Date().toISOString() })}`
  return category
}

export async function renameCategory(db: Db, id: string, name: string): Promise<Category> {
  const clean = name.trim()
  await assertCategoryNameFree(db, clean, id)
  const [row] = await db.sql`UPDATE categories SET name = ${clean} WHERE id = ${id} RETURNING id, name, sort`
  if (!row) throw notFound('ไม่พบหมวดหมู่')
  return toCategory(row)
}

/** Products in the category stay, they just have no category. */
export async function deleteCategory(db: Db, id: string) {
  await db.sql.begin(async (tx) => {
    await tx`UPDATE products SET category_id = NULL WHERE category_id = ${id}`
    await tx`DELETE FROM categories WHERE id = ${id}`
  })
}
