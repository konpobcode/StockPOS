import { connectPostgres, openLocalDb, openPostgresDb, type Db } from '../src/server/db/database'

/**
 * A clean shop database for one test.
 * By default an in-memory SQLite database; with PG_TEST_URL set (see `bun run test:pg`)
 * the same tests run against PostgreSQL.
 */
export async function freshDb(): Promise<Db> {
  const url = process.env.PG_TEST_URL
  if (!url) return openLocalDb(':memory:')
  const sql = connectPostgres(url)
  await sql.unsafe('DROP TABLE IF EXISTS sale_items, sales, stock_movements, products, categories, counters, settings, meta CASCADE')
  await sql.close()
  return openPostgresDb(url)
}

export const closeDb = (db: Db) => db.sql.close()
