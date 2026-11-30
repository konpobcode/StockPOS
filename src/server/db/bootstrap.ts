import { LOCAL_DB_FILE } from '../config'
import { system, useDb } from '../context'
import { friendlyDbError, openLocalDb, openPostgresDb, type Db } from './database'

const closeQuietly = (db: Db | null) => db?.sql.close().catch(() => {})

/**
 * Opens the database chosen in the settings. If Supabase can't be reached (no internet),
 * the app still starts and the settings page shows the problem with a retry button.
 */
export async function connectConfiguredDb() {
  const mode = (await system().getConfig('dbMode')) ?? 'local'
  if (mode === 'supabase') {
    const url = await system().getConfig('supabaseUrl')
    if (url) {
      try {
        await closeQuietly(useDb(await openPostgresDb(url), 'supabase'))
      } catch (err) {
        await closeQuietly(useDb(null, 'supabase', friendlyDbError(err)))
      }
      return
    }
  }
  await closeQuietly(useDb(await openLocalDb(LOCAL_DB_FILE), 'local'))
}

export async function switchToLocal() {
  const local = await openLocalDb(LOCAL_DB_FILE)
  await system().setConfig('dbMode', 'local')
  await closeQuietly(useDb(local, 'local'))
}

export async function switchToSupabase(url: string) {
  const pg = await openPostgresDb(url)
  await system().setConfig('supabaseUrl', url.trim())
  await system().setConfig('dbMode', 'supabase')
  await closeQuietly(useDb(pg, 'supabase'))
}
