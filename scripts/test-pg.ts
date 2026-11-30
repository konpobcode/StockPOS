// Runs every test against PostgreSQL instead of SQLite.
// PGlite is real PostgreSQL compiled to WebAssembly, so no database server needs to be installed;
// the socket server lets Bun.SQL talk to it exactly like it talks to Supabase.
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'

const port = 54329
const pg = await PGlite.create()
const server = new PGLiteSocketServer({ db: pg, port, host: '127.0.0.1', maxConnections: 10 })
await server.start()
const [{ version }] = (await pg.query<{ version: string }>('SELECT version()')).rows
console.log('PostgreSQL for tests:', version.split(' ').slice(0, 2).join(' '))

const tests = Bun.spawn([process.execPath, 'test', ...process.argv.slice(2)], {
  env: { ...process.env, PG_TEST_URL: `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?sslmode=disable` },
  stdout: 'inherit',
  stderr: 'inherit',
})
const code = await tests.exited
await server.stop()
await pg.close()
process.exit(code)
