// bun scripts/local-postgres.ts
// Starts a throw-away PostgreSQL (PGlite, in memory) on port 54330 so you can try the
// "Supabase / PostgreSQL" mode without an account. Paste this in Settings → ที่เก็บข้อมูล:
//   postgresql://postgres:postgres@127.0.0.1:54330/postgres?sslmode=disable
// Data disappears when this program stops.
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'

const port = Number(process.env.PG_PORT ?? 54330)
const pg = await PGlite.create()
const server = new PGLiteSocketServer({ db: pg, port, host: '127.0.0.1', maxConnections: 10 })
await server.start()
console.log(`PostgreSQL (PGlite) พร้อมที่ postgresql://postgres:postgres@127.0.0.1:${port}/postgres?sslmode=disable`)
process.on('SIGINT', async () => {
  await server.stop()
  await pg.close()
  process.exit(0)
})
