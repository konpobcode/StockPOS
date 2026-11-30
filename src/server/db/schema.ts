// One schema, two databases: SQLite (offline file) and PostgreSQL (Supabase).
// Only portable SQL is used, so every query in the services works on both.
//  - ids are text (UUID v7), dates are ISO text, money is integer satang
//  - sale_date is the local "YYYY-MM-DD", so daily/monthly/yearly totals need no date functions

export type Dialect = 'sqlite' | 'postgres'

export const SCHEMA_VERSION = 1

export const BUSINESS_TABLES = ['settings', 'counters', 'categories', 'products', 'stock_movements', 'sales', 'sale_items'] as const
export type BusinessTable = (typeof BUSINESS_TABLES)[number]

/** Columns of every table, used by backup/restore to copy rows safely */
export const TABLE_COLUMNS: Record<BusinessTable, readonly string[]> = {
  settings: ['key', 'value'],
  counters: ['name', 'value'],
  categories: ['id', 'name', 'sort', 'created_at'],
  products: ['id', 'code', 'name', 'category_id', 'unit', 'price', 'cost', 'stock', 'min_stock', 'image', 'image_type', 'image_version', 'active', 'created_at', 'updated_at'],
  stock_movements: ['id', 'product_id', 'type', 'qty', 'balance', 'unit_cost', 'note', 'ref_id', 'created_by', 'created_at'],
  sales: ['id', 'bill_no', 'sale_date', 'created_at', 'subtotal', 'discount', 'total', 'cash_amount', 'transfer_amount', 'received', 'change_due', 'method', 'item_count', 'status', 'void_reason', 'voided_at', 'cashier'],
  sale_items: ['id', 'sale_id', 'product_id', 'code', 'name', 'unit', 'price', 'cost', 'qty', 'total'],
}

export function businessSchema(dialect: Dialect): string[] {
  const BLOB = dialect === 'sqlite' ? 'BLOB' : 'BYTEA'
  const statements = [
    `CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS counters (
      name TEXT PRIMARY KEY,
      value INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      sort INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE,
      name TEXT NOT NULL,
      category_id TEXT REFERENCES categories (id) ON DELETE SET NULL,
      unit TEXT NOT NULL DEFAULT 'ชิ้น',
      price INTEGER NOT NULL,
      cost INTEGER NOT NULL DEFAULT 0,
      stock INTEGER NOT NULL DEFAULT 0,
      min_stock INTEGER NOT NULL DEFAULT 0,
      image ${BLOB},
      image_type TEXT,
      image_version INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS products_name_idx ON products (name)`,
    `CREATE TABLE IF NOT EXISTS stock_movements (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL REFERENCES products (id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      qty INTEGER NOT NULL,
      balance INTEGER NOT NULL,
      unit_cost INTEGER,
      note TEXT,
      ref_id TEXT,
      created_by TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS stock_movements_product_idx ON stock_movements (product_id, created_at)`,
    `CREATE TABLE IF NOT EXISTS sales (
      id TEXT PRIMARY KEY,
      bill_no TEXT NOT NULL UNIQUE,
      sale_date TEXT NOT NULL,
      created_at TEXT NOT NULL,
      subtotal INTEGER NOT NULL,
      discount INTEGER NOT NULL DEFAULT 0,
      total INTEGER NOT NULL,
      cash_amount INTEGER NOT NULL DEFAULT 0,
      transfer_amount INTEGER NOT NULL DEFAULT 0,
      received INTEGER NOT NULL DEFAULT 0,
      change_due INTEGER NOT NULL DEFAULT 0,
      method TEXT NOT NULL,
      item_count INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'paid',
      void_reason TEXT,
      voided_at TEXT,
      cashier TEXT
    )`,
    `CREATE INDEX IF NOT EXISTS sales_date_idx ON sales (sale_date)`,
    `CREATE TABLE IF NOT EXISTS sale_items (
      id TEXT PRIMARY KEY,
      sale_id TEXT NOT NULL REFERENCES sales (id) ON DELETE CASCADE,
      product_id TEXT,
      code TEXT,
      name TEXT NOT NULL,
      unit TEXT NOT NULL,
      price INTEGER NOT NULL,
      cost INTEGER NOT NULL,
      qty INTEGER NOT NULL,
      total INTEGER NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS sale_items_sale_idx ON sale_items (sale_id)`,
    `CREATE INDEX IF NOT EXISTS sale_items_product_idx ON sale_items (product_id)`,
  ]
  if (dialect === 'postgres') {
    // Supabase also publishes tables in the public schema through its REST API.
    // Row Level Security with no policies closes that door; this app connects as the
    // table owner, which is not affected.
    for (const table of ['meta', ...BUSINESS_TABLES]) statements.push(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`)
  }
  return statements
}
