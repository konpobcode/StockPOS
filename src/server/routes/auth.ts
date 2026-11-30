import { Elysia, t } from 'elysia'
import { db, system } from '../context'
import { AppError } from '../errors'
import {
  assertNotLocked,
  assertStrongPassword,
  clearFailures,
  hashPassword,
  hashToken,
  issueRecoveryCode,
  recordFailure,
  recoverAccount,
  SESSION_COOKIE,
  startSession,
  timingDummyHash,
  userFromToken,
  verifyPassword,
} from '../services/auth'
import { getSettings, saveSettings } from '../services/settings'
import { guard } from './guard'

const cookieOptions = (request: Request) => ({
  httpOnly: true, // JavaScript in the page can't read it
  sameSite: 'strict' as const, // other websites can't send it
  path: '/',
  secure: new URL(request.url).protocol === 'https:',
})

const clientKey = (request: Request, server: { requestIP(r: Request): { address: string } | null } | null) => server?.requestIP(request)?.address ?? '-'

export const authRoutes = new Elysia({ prefix: '/api/auth' })
  .use(guard)
  .get('/state', async ({ cookie }) => {
    const needsSetup = (await system().userCount()) === 0
    const user = needsSetup ? null : await userFromToken(cookie[SESSION_COOKIE]?.value)
    // staff have no recovery code: the owner sets a new password for them
    return { needsSetup, user, recoveryReady: user ? user.role !== 'owner' || (await system().hasRecovery(user.id)) : false }
  })
  .post(
    '/setup',
    async ({ body, cookie, request }) => {
      assertStrongPassword(body.password)
      const user = await system().createFirstOwner({
        username: body.username.toLowerCase(),
        name: body.name.trim(),
        passwordHash: await hashPassword(body.password),
      })
      if (!user) throw new AppError(409, 'ตั้งค่าบัญชีเจ้าของร้านไปแล้ว กรุณาเข้าสู่ระบบ')
      if (body.shopName?.trim()) {
        const { shop } = await getSettings(db())
        await saveSettings(db(), 'shop', { ...shop, name: body.shopName.trim() })
      }
      const recoveryCode = await issueRecoveryCode(user.id)
      const session = await startSession(user.id, request.headers.get('user-agent'))
      cookie[SESSION_COOKIE].set({ value: session.token, maxAge: session.maxAge, ...cookieOptions(request) })
      return { user, recoveryCode }
    },
    {
      body: t.Object({
        username: t.String({ minLength: 3, maxLength: 32, pattern: '^[A-Za-z0-9._-]+$' }),
        name: t.String({ minLength: 1, maxLength: 60 }),
        password: t.String({ minLength: 8, maxLength: 128 }),
        shopName: t.Optional(t.String({ maxLength: 120 })),
      }),
    },
  )
  .post(
    '/login',
    async ({ body, cookie, request, server }) => {
      const username = body.username.trim().toLowerCase()
      const key = `login:${username}:${clientKey(request, server)}`
      assertNotLocked(key)
      const account = await system().findLogin(username)
      const ok = await verifyPassword(body.password, account?.passwordHash ?? (await timingDummyHash()))
      if (!account || !ok) {
        recordFailure(key)
        throw new AppError(401, 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง')
      }
      clearFailures(key)
      // told only after the right password, so it reveals nothing to someone guessing
      if (!account.active) throw new AppError(403, 'บัญชีนี้ถูกปิดใช้งาน ติดต่อเจ้าของร้าน')
      const session = await startSession(account.id, request.headers.get('user-agent'))
      cookie[SESSION_COOKIE].set({ value: session.token, maxAge: session.maxAge, ...cookieOptions(request) })
      return { user: { id: account.id, username: account.username, name: account.name, role: account.role } }
    },
    { body: t.Object({ username: t.String({ maxLength: 64 }), password: t.String({ maxLength: 128 }) }) },
  )
  // forgot password: username + recovery code -> new password (and a new recovery code)
  .post(
    '/recover',
    async ({ body, cookie, request, server }) => {
      const key = `recover:${body.username.trim().toLowerCase()}:${clientKey(request, server)}`
      assertNotLocked(key)
      const result = await recoverAccount(body.username, body.code, body.password)
      if (!result) {
        recordFailure(key)
        throw new AppError(400, 'ชื่อผู้ใช้หรือรหัสกู้คืนไม่ถูกต้อง')
      }
      clearFailures(key)
      const session = await startSession(result.user.id, request.headers.get('user-agent'))
      cookie[SESSION_COOKIE].set({ value: session.token, maxAge: session.maxAge, ...cookieOptions(request) })
      return result
    },
    {
      body: t.Object({
        username: t.String({ maxLength: 64 }),
        code: t.String({ maxLength: 40 }),
        password: t.String({ minLength: 8, maxLength: 128 }),
      }),
    },
  )
  .post('/logout', async ({ cookie }) => {
    const token = cookie[SESSION_COOKIE]?.value
    if (typeof token === 'string') await system().deleteSession(hashToken(token))
    cookie[SESSION_COOKIE].remove()
    return { ok: true }
  })
  .post(
    '/password',
    async ({ body, user, cookie }) => {
      await checkLoginPassword(user.id, body.current)
      assertStrongPassword(body.next)
      await system().setPassword(user.id, await hashPassword(body.next))
      // log out every other browser that used the old password
      await system().deleteOtherSessions(user.id, hashToken(String(cookie[SESSION_COOKIE].value)))
      return { ok: true }
    },
    { auth: true, body: t.Object({ current: t.String({ maxLength: 128 }), next: t.String({ minLength: 8, maxLength: 128 }) }) },
  )
  // a new recovery code (the old one stops working), after typing the login password again
  .post(
    '/recovery-code',
    async ({ body, user }) => {
      await checkLoginPassword(user.id, body.password)
      return { recoveryCode: await issueRecoveryCode(user.id) }
    },
    { owner: true, body: t.Object({ password: t.String({ maxLength: 128 }) }) },
  )

/** Asks for the login password again before sensitive changes (with brute-force protection). */
export async function checkLoginPassword(userId: string, password: string) {
  const key = `password:${userId}`
  assertNotLocked(key)
  const hash = await system().passwordHash(userId)
  if (!hash || !(await verifyPassword(password, hash))) {
    recordFailure(key)
    throw new AppError(400, 'รหัสผ่านเข้าระบบไม่ถูกต้อง')
  }
  clearFailures(key)
}
