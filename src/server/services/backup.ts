// Backup = every row of the shop database (pictures included) -> JSON -> gzip -> encrypted.
// The same file restores into the offline database or into Supabase, so it is also
// how a shop moves its data from one to the other.
import path from 'node:path'
import type { Db } from '../db/database'
import { BUSINESS_TABLES, TABLE_COLUMNS, type BusinessTable, type Dialect } from '../db/schema'
import { BackupError, decryptBackup, encryptBackup } from '../lib/backup-crypto'

export interface Snapshot {
  app: 'stock-pos'
  format: 1
  createdAt: string
  source: Dialect
  tables: Record<BusinessTable, Record<string, unknown>[]>
}

const INTEGER_COLUMNS: Record<BusinessTable, readonly string[]> = {
  settings: [],
  counters: ['value'],
  categories: ['sort'],
  products: ['price', 'cost', 'stock', 'min_stock', 'image_version', 'active'],
  stock_movements: ['qty', 'balance', 'unit_cost'],
  sales: ['subtotal', 'discount', 'total', 'cash_amount', 'transfer_amount', 'received', 'change_due', 'item_count'],
  sale_items: ['price', 'cost', 'qty', 'total'],
}

const damaged = () => new BackupError('damaged', 'ข้อมูลในไฟล์สำรองไม่ถูกต้อง')

/** Keeps only known columns, in a fixed order, with the right types. */
function cleanRow(table: BusinessTable, row: Record<string, unknown>, direction: 'export' | 'import') {
  const out: Record<string, unknown> = {}
  for (const column of TABLE_COLUMNS[table]) {
    const value = row[column] ?? null
    if (value === null) out[column] = null
    else if (column === 'image') {
      if (direction === 'export') out[column] = Buffer.from(value as Uint8Array).toString('base64')
      else if (typeof value === 'string') out[column] = new Uint8Array(Buffer.from(value, 'base64'))
      else throw damaged()
    } else if (INTEGER_COLUMNS[table].includes(column)) {
      const n = Number(value)
      if (!Number.isSafeInteger(n)) throw damaged()
      out[column] = n
    } else out[column] = String(value)
  }
  return out
}

export async function takeSnapshot(db: Db): Promise<Snapshot> {
  const tables = {} as Snapshot['tables']
  for (const table of BUSINESS_TABLES) {
    // table names come from the fixed list above, never from a request
    const rows = await db.sql`SELECT * FROM ${db.sql.unsafe(table)}`
    tables[table] = rows.map((row: Record<string, unknown>) => cleanRow(table, row, 'export'))
  }
  return { app: 'stock-pos', format: 1, createdAt: new Date().toISOString(), source: db.dialect, tables }
}

export async function createBackupFile(db: Db, password: string): Promise<Uint8Array> {
  const json = JSON.stringify(await takeSnapshot(db))
  return encryptBackup(Bun.gzipSync(new TextEncoder().encode(json)), password)
}

/** Decrypts and checks a backup file. Throws BackupError with a Thai message. */
export async function readBackupFile(file: Uint8Array, password: string): Promise<Snapshot> {
  const plain = await decryptBackup(file, password)
  let data: any
  try {
    data = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(new Uint8Array(plain))))
  } catch {
    throw damaged()
  }
  if (!data || data.app !== 'stock-pos' || data.format !== 1 || typeof data.tables !== 'object') throw damaged()
  for (const table of BUSINESS_TABLES) {
    if (!Array.isArray(data.tables[table])) throw damaged()
    if (data.tables[table].some((row: unknown) => !row || typeof row !== 'object')) throw damaged()
  }
  return data as Snapshot
}

export function snapshotCounts(snapshot: Snapshot) {
  return {
    products: snapshot.tables.products.length,
    sales: snapshot.tables.sales.length,
    movements: snapshot.tables.stock_movements.length,
  }
}

/** Replaces all shop data with the snapshot, in one transaction (all or nothing). */
export async function restoreSnapshot(db: Db, snapshot: Snapshot) {
  const rowsByTable = BUSINESS_TABLES.map((table) => [table, snapshot.tables[table].map((row) => cleanRow(table, row, 'import'))] as const)
  await db.sql.begin(async (tx) => {
    for (const table of [...BUSINESS_TABLES].reverse()) await tx`DELETE FROM ${tx.unsafe(table)}`
    for (const [table, rows] of rowsByTable) {
      for (let i = 0; i < rows.length; i += 200) {
        await tx`INSERT INTO ${tx.unsafe(table)} ${tx(rows.slice(i, i + 200))}`
      }
    }
  })
}

/** "before-restore-20261129-143005.stkbak" */
export function backupFileName(prefix: string, date = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0')
  const stamp = `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`
  return `${prefix}-${stamp}.stkbak`
}

/** Saves an encrypted copy of the current data in the backups folder (used right before a restore). */
export async function writeSafetyCopy(db: Db, password: string, folder: string): Promise<string> {
  const name = backupFileName('before-restore')
  await Bun.write(path.join(folder, name), await createBackupFile(db, password))
  return name
}
