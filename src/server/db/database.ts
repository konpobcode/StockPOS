import { SQL } from 'bun'
import { businessSchema, SCHEMA_VERSION, type Dialect } from './schema'

/** A connected shop database: the offline SQLite file or Supabase PostgreSQL */
export interface Db {
  sql: SQL
  dialect: Dialect
  /** where the data is, for the settings page; never contains a password */
  location: string
}

/** PostgreSQL returns count/sum as text (bigint); SQLite returns numbers. */
export const num = (value: unknown): number => Number(value ?? 0)

export async function openLocalDb(filename: string): Promise<Db> {
  const sql = new SQL({ adapter: 'sqlite', filename })
  await sql.unsafe('PRAGMA journal_mode = WAL')
  await sql.unsafe('PRAGMA foreign_keys = ON')
  await sql.unsafe('PRAGMA busy_timeout = 5000')
  const db: Db = { sql, dialect: 'sqlite', location: filename }
  await migrate(db)
  return db
}

export function parsePostgresUrl(url: string): URL {
  let parsed: URL
  try {
    parsed = new URL(url.trim())
  } catch {
    throw new Error('รูปแบบ connection string ไม่ถูกต้อง')
  }
  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new Error('connection string ต้องขึ้นต้นด้วย postgresql://')
  }
  return parsed
}

/** "postgres.abcd@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres" (no password) */
export function describePostgresUrl(url: string): string {
  const u = parsePostgresUrl(url)
  return `${decodeURIComponent(u.username) || 'postgres'}@${u.hostname}:${u.port || '5432'}${u.pathname}`
}

export function connectPostgres(url: string): SQL {
  const parsed = parsePostgresUrl(url)
  return new SQL({
    url: url.trim(),
    adapter: 'postgres',
    // Supabase's connection pooler does not keep named prepared statements
    prepare: false,
    max: 5,
    idleTimeout: 60,
    connectionTimeout: 10,
    // encrypt the connection unless the connection string says otherwise
    ...(parsed.searchParams.has('sslmode') ? {} : { tls: 'require' as const }),
  })
}

export async function openPostgresDb(url: string): Promise<Db> {
  const sql = connectPostgres(url)
  try {
    await sql`SELECT 1`
    const db: Db = { sql, dialect: 'postgres', location: describePostgresUrl(url) }
    await migrate(db)
    return db
  } catch (err) {
    await sql.close().catch(() => {})
    throw err
  }
}

/** Creates missing tables. Safe to run every start. */
export async function migrate(db: Db) {
  for (const statement of businessSchema(db.dialect)) await db.sql.unsafe(statement)
  await db.sql`
    INSERT INTO meta (key, value) VALUES ('schema_version', ${String(SCHEMA_VERSION)})
    ON CONFLICT (key) DO UPDATE SET value = excluded.value`
}

export async function tableCounts(db: Db) {
  const [row] = await db.sql`
    SELECT
      (SELECT count(*) FROM products WHERE active = 1) AS products,
      (SELECT count(*) FROM sales) AS sales,
      (SELECT count(*) FROM stock_movements) AS movements`
  return { products: num(row.products), sales: num(row.sales), movements: num(row.movements) }
}

/** Turns driver errors into Thai messages a shop owner can act on */
export function friendlyDbError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err)
  const code = (err as { code?: string })?.code ?? ''
  const text = `${code} ${message}`.toLowerCase()
  if (text.includes('password authentication failed') || text.includes('28p01')) return 'รหัสผ่านฐานข้อมูลไม่ถูกต้อง'
  if (text.includes('tenant or user not found')) return 'ไม่พบโปรเจกต์นี้ ตรวจสอบชื่อผู้ใช้ (postgres.xxxx) และ host ใน connection string'
  if (text.includes('enotfound') || text.includes('getaddrinfo') || text.includes('dns')) return 'หาเซิร์ฟเวอร์ไม่เจอ ตรวจสอบอินเทอร์เน็ตหรือ host ใน connection string'
  if (text.includes('timeout') || text.includes('timed out')) return 'เชื่อมต่อนานเกินไป ตรวจสอบอินเทอร์เน็ต หรือใช้ connection string แบบ Session pooler'
  if (text.includes('econnrefused') || text.includes('connection refused')) return 'เซิร์ฟเวอร์ปฏิเสธการเชื่อมต่อ ตรวจสอบ host และ port'
  return message
}
