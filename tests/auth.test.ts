import { beforeEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { SQL } from 'bun'
import { setSystem, system } from '../src/server/context'
import { SystemStore } from '../src/server/db/system'
import { AppError } from '../src/server/errors'
import {
  hashPassword,
  hashToken,
  issueRecoveryCode,
  newRecoveryCode,
  normalizeRecoveryCode,
  recoverAccount,
  temporaryPassword,
  verifyPassword,
} from '../src/server/services/auth'

describe('recovery codes', () => {
  test('format: 16 easy-to-read characters, 80 random bits', () => {
    const code = newRecoveryCode()
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$/)
    expect(new Set(Array.from({ length: 200 }, newRecoveryCode)).size).toBe(200)
    expect(temporaryPassword()).toMatch(/^[0-9a-hjkmnp-tv-z]{4}(-[0-9a-hjkmnp-tv-z]{4}){2}$/)
  })

  test('typing mistakes that do not matter are forgiven', () => {
    expect(normalizeRecoveryCode(' 7kq2-m9xd 4trv-hzoa ')).toBe('7KQ2M9XD4TRVHZ0A')
    expect(normalizeRecoveryCode('ILil')).toBe('1111')
  })
})

describe('forgot password', () => {
  beforeEach(async () => {
    setSystem(await SystemStore.open(':memory:'))
  })

  async function owner(password = 'first-Password1') {
    const user = (await system().createFirstOwner({ username: 'owner', name: 'เจ้าของ', passwordHash: await hashPassword(password) }))!
    const code = await issueRecoveryCode(user.id)
    return { user, code }
  }

  test('right code: new password, everyone logged out, code replaced', async () => {
    const { user, code } = await owner()
    await system().createSession(hashToken('old-browser-token-000000000'), user.id, new Date(Date.now() + 86_400_000).toISOString(), null)
    const typed = code.toLowerCase().replaceAll('-', ' ').replaceAll('0', 'o')

    const result = await recoverAccount('Owner', typed, 'new-Password2')
    expect(result?.user.username).toBe('owner')
    expect(result?.recoveryCode).not.toBe(code)
    expect(await verifyPassword('new-Password2', (await system().passwordHash(user.id))!)).toBe(true)
    expect(await system().sessionUser(hashToken('old-browser-token-000000000'))).toBeNull()
    // a code works once: the old one is now refused, the new one works
    expect(await recoverAccount('owner', code, 'another-Password3')).toBeNull()
    expect(await recoverAccount('owner', result!.recoveryCode, 'another-Password3')).not.toBeNull()
  })

  test('wrong code or unknown user changes nothing', async () => {
    const { user } = await owner('keep-this-Password')
    expect(await recoverAccount('owner', newRecoveryCode(), 'new-Password2')).toBeNull()
    expect(await recoverAccount('nobody', newRecoveryCode(), 'new-Password2')).toBeNull()
    expect(await verifyPassword('keep-this-Password', (await system().passwordHash(user.id))!)).toBe(true)
  })

  test('a weak new password is refused before the code is used', async () => {
    const { code } = await owner()
    const err = await recoverAccount('owner', code, '1234567').then(
      () => null,
      (e) => e,
    )
    expect(err).toBeInstanceOf(AppError)
    expect(await recoverAccount('owner', code, 'good-Password9')).not.toBeNull()
  })
})

describe('system database upgrade', () => {
  test('an older system.db gets the recovery column and keeps its accounts', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'stockpos-'))
    const file = path.join(dir, 'system.db')
    const old = new SQL({ adapter: 'sqlite', filename: file })
    await old.unsafe(`CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password_hash TEXT NOT NULL, role TEXT NOT NULL, created_at TEXT NOT NULL)`)
    await old`INSERT INTO users ${old({ id: 'u1', username: 'owner', name: 'เดิม', password_hash: await hashPassword('old-Password1'), role: 'owner', created_at: new Date().toISOString() })}`
    await old.close()

    const store = await SystemStore.open(file)
    setSystem(store)
    expect((await store.listUsers()).map((u) => u.username)).toEqual(['owner'])
    expect(await store.hasRecovery('u1')).toBe(false)
    const code = await issueRecoveryCode('u1')
    expect(await store.hasRecovery('u1')).toBe(true)
    expect(await recoverAccount('owner', code, 'new-Password2')).not.toBeNull()
    await store.sql.close()
    rmSync(dir, { recursive: true, force: true })
  })
})
