import { randomBytes } from 'node:crypto'
import { system } from '../context'
import { AppError } from '../errors'
import type { UserInfo } from '../../shared/types'

export const SESSION_COOKIE = 'sid'
export const SESSION_DAYS = 7

/** The browser keeps the token; the database keeps only its SHA-256. */
export const hashToken = (token: string) => new Bun.CryptoHasher('sha256').update(token).digest('hex')

/** Argon2id, the current recommendation for storing passwords */
export const hashPassword = (password: string) => Bun.password.hash(password, { algorithm: 'argon2id' })
export const verifyPassword = (password: string, hash: string) => Bun.password.verify(password, hash)

// passwords people pick first; refused even when long enough
const COMMON_PASSWORDS = new Set([
  'password', 'password1', 'password12', 'password123', 'passw0rd', 'qwertyui', 'qwerty123', 'qwertyuiop', 'asdfghjk',
  'abc12345', 'abcd1234', 'a1234567', 'iloveyou', 'admin123', 'administrator', 'welcome1', 'letmein1', 'changeme',
  'sawasdee', 'sawatdee', 'thailand', 'bangkok1', '12341234', '11223344', '12344321', '1q2w3e4r', '1qaz2wsx', 'zaq12wsx',
  '1234567890', '0123456789', '0987654321', '1122334455', '1234512345', '0000000000', '1111111111',
])

/** abcdefgh, 98765432, ... */
function isSequence(text: string) {
  let up = true
  let down = true
  for (let i = 1; i < text.length; i++) {
    const step = text.charCodeAt(i) - text.charCodeAt(i - 1)
    if (step !== 1) up = false
    if (step !== -1) down = false
  }
  return up || down
}

/** @param minLength 8 for logins; backups use 10 because a stolen backup file can be attacked offline */
export function assertStrongPassword(password: string, minLength = 8) {
  if (password.length < minLength) throw new AppError(400, `รหัสผ่านต้องยาวอย่างน้อย ${minLength} ตัวอักษร`)
  const lower = password.toLowerCase()
  if (/^(.)\1+$/.test(password) || isSequence(lower) || COMMON_PASSWORDS.has(lower)) {
    throw new AppError(400, 'รหัสผ่านนี้เดาง่ายเกินไป ลองผสมตัวอักษร ตัวเลข หรือใช้เป็นวลี')
  }
  if (/^\d+$/.test(password) && password.length < 10) {
    throw new AppError(400, 'ถ้าใช้ตัวเลขล้วน ต้องยาวอย่างน้อย 10 หลัก (ตัวเลขสั้น ๆ เช่น วันเกิด เดาง่าย)')
  }
}

/** a hash of nothing, so a wrong username takes as long to check as a wrong password */
let dummyHash: Promise<string> | null = null
export const timingDummyHash = () => (dummyHash ??= hashPassword('timing-equaliser-' + crypto.randomUUID()))

// ------------------------------------------------------------------ recovery codes
// A one-time code shown when the account is created. With it the owner can set a new
// password on the login page. 16 characters = 80 random bits; only its hash is stored.

const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ' // no I, L, O, U: easy to read back

function randomChars(count: number): string {
  // 256 is a multiple of 32, so taking 5 bits of each byte keeps every character equally likely
  return [...crypto.getRandomValues(new Uint8Array(count))].map((b) => CODE_ALPHABET[b & 31]).join('')
}

/** "7KQ2-M9XD-4TRV-HZ3A" */
export const newRecoveryCode = () => randomChars(16).match(/.{4}/g)!.join('-')

/** typed codes may be lower case, contain spaces or dashes, or O/I/L instead of 0/1 */
export const normalizeRecoveryCode = (input: string) =>
  input
    .toUpperCase()
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1')
    .replace(/[^0-9A-Z]/g, '')

/** "k7qm-9xd4-trvh": what the reset command gives; the owner changes it after logging in */
export const temporaryPassword = () => randomChars(12).toLowerCase().match(/.{4}/g)!.join('-')

/** Makes a new recovery code for the user (the old one stops working) and returns it once. */
export async function issueRecoveryCode(userId: string): Promise<string> {
  const code = newRecoveryCode()
  await system().setRecoveryHash(userId, await hashPassword(normalizeRecoveryCode(code)))
  return code
}

/**
 * Forgot password: username + recovery code + new password.
 * Returns null when the username or code is wrong. On success every session of the user is
 * ended and a new recovery code replaces the used one.
 */
export async function recoverAccount(username: string, code: string, newPassword: string): Promise<{ user: UserInfo; recoveryCode: string } | null> {
  assertStrongPassword(newPassword)
  const account = await system().findLogin(username.trim().toLowerCase())
  const typed = normalizeRecoveryCode(code)
  const ok = await verifyPassword(typed, account?.recoveryHash ?? (await timingDummyHash()))
  if (!account || !account.active || !account.recoveryHash || !ok || typed.length !== 16) return null
  await system().setPassword(account.id, await hashPassword(newPassword))
  await system().deleteAllSessions(account.id)
  const recoveryCode = await issueRecoveryCode(account.id)
  return { user: { id: account.id, username: account.username, name: account.name, role: account.role }, recoveryCode }
}

export async function startSession(userId: string, userAgent: string | null) {
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000)
  await system().createSession(hashToken(token), userId, expiresAt.toISOString(), userAgent?.slice(0, 200) ?? null)
  return { token, maxAge: SESSION_DAYS * 86_400 }
}

export async function userFromToken(token: unknown): Promise<UserInfo | null> {
  if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null
  const tokenHash = hashToken(token)
  const user = await system().sessionUser(tokenHash)
  if (!user) return null
  // sliding expiry: renew once a day while the shop keeps using it
  const renewAfter = Date.parse(user.expiresAt) - (SESSION_DAYS - 1) * 86_400_000
  if (Date.now() > renewAfter) await system().extendSession(tokenHash, new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString())
  return { id: user.id, username: user.username, name: user.name, role: user.role }
}

// ------------------------------------------------------------------ brute-force protection
// 5 wrong tries within 15 minutes (same account + device, or backup + user) locks for 5 minutes.
// Every further lock doubles the wait: 5, 10, 20, 40, then 60 minutes at most.

const MAX_FAILURES = 5
const WINDOW_MS = 15 * 60_000
const FIRST_LOCK_MS = 5 * 60_000
const MAX_LOCK_MS = 60 * 60_000
const failures = new Map<string, { count: number; since: number; lockedUntil: number; locks: number }>()

export function assertNotLocked(key: string, now = Date.now()) {
  const entry = failures.get(key)
  if (entry && entry.lockedUntil > now) {
    const minutes = Math.ceil((entry.lockedUntil - now) / 60_000)
    throw new AppError(429, `ใส่รหัสผิดหลายครั้งเกินไป กรุณารอ ${minutes} นาที`)
  }
}

export function recordFailure(key: string, now = Date.now()) {
  const entry = failures.get(key) ?? { count: 0, since: now, lockedUntil: 0, locks: 0 }
  if (now - entry.since > WINDOW_MS) {
    entry.count = 0
    entry.since = now
  }
  entry.count += 1
  if (entry.count >= MAX_FAILURES) {
    entry.lockedUntil = now + Math.min(FIRST_LOCK_MS * 2 ** entry.locks, MAX_LOCK_MS)
    entry.locks += 1
    entry.count = 0
    entry.since = now
  }
  failures.set(key, entry)
  // forget old entries so trying many different usernames can't fill the memory
  if (failures.size > 5000) {
    for (const [k, e] of failures) if (e.lockedUntil < now && now - e.since > WINDOW_MS) failures.delete(k)
  }
}

export function clearFailures(key: string) {
  failures.delete(key)
}
