// The system database always stays on this computer (data/system.db).
// It holds login accounts, sessions and app configuration, so switching the shop
// data between offline and Supabase never logs anyone out.
import { SQL } from 'bun'
import type { Account, Role, UserInfo } from '../../shared/types'

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL,
    recovery_hash TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    user_agent TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
]

/** Keys stored in the config table */
export interface SystemConfig {
  dbMode: 'local' | 'supabase'
  supabaseUrl: string
  backupPasswordHash: string
  lastBackupAt: string
}

type UserRow = { id: string; username: string; name: string; role: Role; password_hash: string; recovery_hash: string | null; active: number; created_at: string }

const toUser = (row: UserRow): UserInfo => ({ id: row.id, username: row.username, name: row.name, role: row.role })
const toAccount = (row: UserRow): Account => ({ ...toUser(row), active: Number(row.active) === 1, createdAt: row.created_at })

export class SystemStore {
  private constructor(readonly sql: SQL) {}

  static async open(filename: string) {
    const sql = new SQL({ adapter: 'sqlite', filename })
    await sql.unsafe('PRAGMA journal_mode = WAL')
    await sql.unsafe('PRAGMA foreign_keys = ON')
    for (const statement of SCHEMA) await sql.unsafe(statement)
    // databases made by older versions miss some columns
    const columns = (await sql`SELECT name FROM pragma_table_info('users')`).map((c: { name: string }) => c.name)
    if (!columns.includes('recovery_hash')) await sql.unsafe('ALTER TABLE users ADD COLUMN recovery_hash TEXT')
    if (!columns.includes('active')) await sql.unsafe('ALTER TABLE users ADD COLUMN active INTEGER NOT NULL DEFAULT 1')
    return new SystemStore(sql)
  }

  async getConfig<K extends keyof SystemConfig>(key: K): Promise<SystemConfig[K] | null> {
    const [row] = await this.sql`SELECT value FROM config WHERE key = ${key}`
    return row ? (JSON.parse(row.value) as SystemConfig[K]) : null
  }

  async setConfig<K extends keyof SystemConfig>(key: K, value: SystemConfig[K]) {
    await this.sql`
      INSERT INTO config (key, value) VALUES (${key}, ${JSON.stringify(value)})
      ON CONFLICT (key) DO UPDATE SET value = excluded.value`
  }

  async deleteConfig(key: keyof SystemConfig) {
    await this.sql`DELETE FROM config WHERE key = ${key}`
  }

  async userCount(): Promise<number> {
    const [row] = await this.sql`SELECT count(*) AS n FROM users`
    return Number(row.n)
  }

  async listUsers(): Promise<Account[]> {
    const rows = await this.sql`SELECT * FROM users ORDER BY created_at`
    return rows.map(toAccount)
  }

  async getAccount(id: string): Promise<Account | null> {
    const [row] = await this.sql`SELECT * FROM users WHERE id = ${id}`
    return row ? toAccount(row as UserRow) : null
  }

  /** returns null when the username is taken */
  async createUser(input: { username: string; name: string; passwordHash: string; role: Role }): Promise<Account | null> {
    const [taken] = await this.sql`SELECT id FROM users WHERE username = ${input.username}`
    if (taken) return null
    const row = {
      id: Bun.randomUUIDv7(),
      username: input.username,
      name: input.name,
      role: input.role,
      password_hash: input.passwordHash,
      recovery_hash: null,
      active: 1,
      created_at: new Date().toISOString(),
    }
    await this.sql`INSERT INTO users ${this.sql(row)}`
    return toAccount(row as UserRow)
  }

  async setActive(userId: string, active: boolean) {
    await this.sql`UPDATE users SET active = ${active ? 1 : 0} WHERE id = ${userId}`
  }

  /** sessions go with it (ON DELETE CASCADE); bills keep the cashier's name as text */
  async deleteUser(userId: string) {
    await this.sql`DELETE FROM sessions WHERE user_id = ${userId}`
    await this.sql`DELETE FROM users WHERE id = ${userId}`
  }

  /** Creates the first owner account; returns null if an account already exists. */
  async createFirstOwner(input: { username: string; name: string; passwordHash: string }): Promise<UserInfo | null> {
    return this.sql.begin(async (tx) => {
      const [row] = await tx`SELECT count(*) AS n FROM users`
      if (Number(row.n) > 0) return null
      const user = { id: Bun.randomUUIDv7(), username: input.username, name: input.name, role: 'owner' as const }
      await tx`INSERT INTO users ${tx({ ...user, password_hash: input.passwordHash, recovery_hash: null, active: 1, created_at: new Date().toISOString() })}`
      return user
    })
  }

  async findLogin(username: string): Promise<(UserInfo & { passwordHash: string; recoveryHash: string | null; active: boolean }) | null> {
    const [row] = await this.sql`SELECT * FROM users WHERE username = ${username}`
    return row ? { ...toUser(row as UserRow), passwordHash: row.password_hash, recoveryHash: row.recovery_hash ?? null, active: Number(row.active) === 1 } : null
  }

  async passwordHash(userId: string): Promise<string | null> {
    const [row] = await this.sql`SELECT password_hash FROM users WHERE id = ${userId}`
    return row?.password_hash ?? null
  }

  async setPassword(userId: string, passwordHash: string) {
    await this.sql`UPDATE users SET password_hash = ${passwordHash} WHERE id = ${userId}`
  }

  async setRecoveryHash(userId: string, recoveryHash: string) {
    await this.sql`UPDATE users SET recovery_hash = ${recoveryHash} WHERE id = ${userId}`
  }

  async hasRecovery(userId: string): Promise<boolean> {
    const [row] = await this.sql`SELECT recovery_hash FROM users WHERE id = ${userId}`
    return Boolean(row?.recovery_hash)
  }

  async createSession(tokenHash: string, userId: string, expiresAt: string, userAgent: string | null) {
    await this.sql`
      INSERT INTO sessions ${this.sql({ token_hash: tokenHash, user_id: userId, expires_at: expiresAt, created_at: new Date().toISOString(), user_agent: userAgent })}`
  }

  async sessionUser(tokenHash: string): Promise<(UserInfo & { expiresAt: string }) | null> {
    const [row] = await this.sql`
      SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ${tokenHash} AND s.expires_at > ${new Date().toISOString()} AND u.active = 1`
    return row ? { ...toUser(row as UserRow), expiresAt: row.expires_at } : null
  }

  async extendSession(tokenHash: string, expiresAt: string) {
    await this.sql`UPDATE sessions SET expires_at = ${expiresAt} WHERE token_hash = ${tokenHash}`
  }

  async deleteSession(tokenHash: string) {
    await this.sql`DELETE FROM sessions WHERE token_hash = ${tokenHash}`
  }

  /** Logs the user out everywhere except the current browser */
  async deleteOtherSessions(userId: string, keepTokenHash: string) {
    await this.sql`DELETE FROM sessions WHERE user_id = ${userId} AND token_hash <> ${keepTokenHash}`
  }

  /** Logs the user out everywhere (after a password reset) */
  async deleteAllSessions(userId: string) {
    await this.sql`DELETE FROM sessions WHERE user_id = ${userId}`
  }

  async purgeExpiredSessions() {
    await this.sql`DELETE FROM sessions WHERE expires_at <= ${new Date().toISOString()}`
  }
}
