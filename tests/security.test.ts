// Security checks that send real HTTP requests through the whole app (app.handle).
import { beforeAll, describe, expect, test } from 'bun:test'
import { app } from '../src/server/app'
import { setSystem, useDb } from '../src/server/context'
import { openLocalDb } from '../src/server/db/database'
import { SystemStore } from '../src/server/db/system'
import { AppError } from '../src/server/errors'
import { isAllowedHost, isSameOrigin } from '../src/server/lib/request-guard'
import { assertNotLocked, assertStrongPassword, recordFailure } from '../src/server/services/auth'

beforeAll(async () => {
  setSystem(await SystemStore.open(':memory:'))
  useDb(await openLocalDb(':memory:'), 'local')
})

const send = (path: string, init: RequestInit = {}, host = 'localhost:3000') => app.handle(new Request(`http://${host}${path}`, init))
const json = (body: unknown, extra: Record<string, string> = {}) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', ...extra },
  body: JSON.stringify(body),
})

describe('who may talk to the server', () => {
  test('host names: this computer and the shop network only (DNS rebinding blocked)', () => {
    for (const ok of ['localhost:3000', '127.0.0.1:3000', '192.168.1.20:3000', '[::1]:3000', 'pos-pc.local:3000']) {
      expect(isAllowedHost(`http://${ok}/api/auth/state`)).toBe(true)
    }
    for (const bad of ['attacker.example:3000', '127.0.0.1.nip.io:3000', 'localhost.attacker.example']) {
      expect(isAllowedHost(`http://${bad}/api/auth/state`)).toBe(false)
    }
  })

  test('origins: our own pages only', () => {
    expect(isSameOrigin(null, 'http://localhost:3000/api')).toBe(true)
    expect(isSameOrigin('http://localhost:3000', 'http://localhost:3000/api')).toBe(true)
    expect(isSameOrigin('https://evil.example', 'http://localhost:3000/api')).toBe(false)
    expect(isSameOrigin('null', 'http://localhost:3000/api')).toBe(false)
  })

  test('the API refuses a foreign host name and write requests from other websites', async () => {
    expect((await send('/api/auth/state', {}, 'attacker.example:3000')).status).toBe(403)
    expect((await send('/api/auth/login', json({ username: 'a', password: 'b' }, { origin: 'https://evil.example' }))).status).toBe(403)
    expect((await send('/api/auth/state')).status).toBe(200)
  })
})

describe('login is required everywhere', () => {
  // health only says "stock-pos is running" (used by reset-program); it holds no shop data
  const PUBLIC = new Set(['GET /api/health', 'GET /api/auth/state', 'POST /api/auth/setup', 'POST /api/auth/login', 'POST /api/auth/recover', 'POST /api/auth/logout'])

  test('no API route answers without a session', async () => {
    const routes = app.routes.filter((r) => r.path.startsWith('/api/') && !PUBLIC.has(`${r.method} ${r.path}`))
    expect(routes.length).toBeGreaterThan(30)
    for (const route of routes) {
      const path = route.path.replace(/:\w+/g, 'x')
      const res = await send(path, route.method === 'GET' ? {} : { ...json({}), method: route.method })
      // 401 = not logged in; 400 = the request was refused even before the login check. Never data.
      expect({ route: `${route.method} ${route.path}`, status: res.status }).toEqual({ route: `${route.method} ${route.path}`, status: res.status === 400 ? 400 : 401 })
    }
  })

  test('first setup: secure cookie, then setup is closed', async () => {
    const res = await send('/api/auth/setup', json({ username: 'owner', name: 'เจ้าของ', password: 'Shop-owner-2569' }))
    expect(res.status).toBe(200)
    const cookie = res.headers.get('set-cookie') ?? ''
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Strict')
    expect(cookie).toContain('Path=/')
    const body = (await res.json()) as { recoveryCode: string }
    expect(body.recoveryCode).toMatch(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){3}$/)
    // a second setup must not create another owner
    expect((await send('/api/auth/setup', json({ username: 'hacker', name: 'x', password: 'Another-pass-99' }))).status).toBe(409)
    // the session works
    const token = /sid=([^;]+)/.exec(cookie)![1]
    expect((await send('/api/settings', { headers: { cookie: `sid=${token}` } })).status).toBe(200)
    expect((await send('/api/settings', { headers: { cookie: 'sid=forged-token-1234567890abcdef' } })).status).toBe(401)
  })

  test('guessing the password gets locked out', async () => {
    const statuses: number[] = []
    for (let i = 0; i < 7; i++) statuses.push((await send('/api/auth/login', json({ username: 'owner', password: `wrong-guess-${i}` }))).status)
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429, 429])
  })
})

describe('passwords', () => {
  const refused = (password: string, min?: number) => {
    expect(() => assertStrongPassword(password, min)).toThrow(AppError)
  }
  test('easy passwords are refused', () => {
    for (const p of ['1234567', '12345678', '1234567890', 'password1', 'abcdefgh', 'aaaaaaaa', 'Qwertyui', '25690101']) refused(p)
    refused('Shop#2569', 10) // backup passwords need 10+
  })
  test('reasonable passwords are accepted', () => {
    for (const p of ['ร้านป้าแดง2569', 'kaimuk-shop-77', '0812345678', 'P@ssw0rd!Shop']) assertStrongPassword(p)
    assertStrongPassword('ร้านป้าแดง@ตลาดใหม่', 10)
  })
})

describe('lockout timing', () => {
  const minutes = (m: number) => m * 60_000
  test('5 wrong tries lock 5 minutes; locking again doubles the wait', () => {
    const key = 'test:escalation'
    const start = 1_000_000_000_000
    for (let i = 0; i < 5; i++) recordFailure(key, start)
    expect(() => assertNotLocked(key, start + minutes(4))).toThrow(AppError)
    assertNotLocked(key, start + minutes(5) + 1)
    const again = start + minutes(6)
    for (let i = 0; i < 5; i++) recordFailure(key, again)
    expect(() => assertNotLocked(key, again + minutes(9))).toThrow(AppError)
    assertNotLocked(key, again + minutes(10) + 1)
  })
  test('a few typos spread over the day never lock the account', () => {
    const key = 'test:spread'
    const start = 2_000_000_000_000
    for (let i = 0; i < 12; i++) recordFailure(key, start + i * minutes(20))
    assertNotLocked(key, start + 12 * minutes(20))
  })
})
