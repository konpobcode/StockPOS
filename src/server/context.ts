// Holds the open databases. Routes call db() to get the shop database that is in use right now.
import type { Db } from './db/database'
import type { SystemStore } from './db/system'
import { AppError } from './errors'

export type DbMode = 'local' | 'supabase'

const state: { system: SystemStore | null; db: Db | null; mode: DbMode; error: string | null } = {
  system: null,
  db: null,
  mode: 'local',
  error: null,
}

export function setSystem(store: SystemStore) {
  state.system = store
}

export function system(): SystemStore {
  if (!state.system) throw new Error('system database is not open')
  return state.system
}

/** Switches the shop database; returns the previous one so the caller can close it. */
export function useDb(db: Db | null, mode: DbMode, error: string | null = null): Db | null {
  const previous = state.db
  state.db = db
  state.mode = mode
  state.error = error
  return previous
}

export function db(): Db {
  if (!state.db) {
    throw new AppError(503, state.error ? `เชื่อมต่อฐานข้อมูลไม่ได้: ${state.error}` : 'ฐานข้อมูลยังไม่พร้อม')
  }
  return state.db
}

export function dbState() {
  return { mode: state.mode, connected: state.db !== null, error: state.error, location: state.db?.location ?? null }
}
