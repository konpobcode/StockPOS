// Staff accounts: only the owner can add them, set their password, switch them off or delete them.
// A staff account can sell and see today's bills, nothing else (see the `owner: true` routes).
import { Elysia, t } from 'elysia'
import { system } from '../context'
import { AppError, notFound } from '../errors'
import { assertStrongPassword, hashPassword } from '../services/auth'
import { guard } from './guard'

/** owner accounts can't be changed from here: the owner uses Settings > account */
async function staffAccount(id: string) {
  const account = await system().getAccount(id)
  if (!account) throw notFound('ไม่พบบัญชีนี้')
  if (account.role === 'owner') throw new AppError(403, 'แก้ไขบัญชีเจ้าของร้านจากตรงนี้ไม่ได้')
  return account
}

const password = t.String({ minLength: 8, maxLength: 128 })

export const userRoutes = new Elysia({ prefix: '/api/users' })
  .use(guard)
  .guard({ owner: true }, (app) =>
    app
      .get('/', () => system().listUsers())
      .post(
        '/',
        async ({ body }) => {
          assertStrongPassword(body.password)
          const account = await system().createUser({
            username: body.username.trim().toLowerCase(),
            name: body.name.trim(),
            passwordHash: await hashPassword(body.password),
            role: 'staff',
          })
          if (!account) throw new AppError(409, `ชื่อผู้ใช้ "${body.username}" มีคนใช้แล้ว`)
          return account
        },
        {
          body: t.Object({
            username: t.String({ minLength: 3, maxLength: 32, pattern: '^[A-Za-z0-9._-]+$' }),
            name: t.String({ minLength: 1, maxLength: 60 }),
            password,
          }),
        },
      )
      // staff forgot the password: the owner sets a new one; the staff member is logged out everywhere
      .post(
        '/:id/password',
        async ({ params, body }) => {
          const account = await staffAccount(params.id)
          assertStrongPassword(body.password)
          await system().setPassword(account.id, await hashPassword(body.password))
          await system().deleteAllSessions(account.id)
          return { ok: true }
        },
        { body: t.Object({ password }) },
      )
      // switch off = can't log in any more, and is logged out right away (history stays)
      .post(
        '/:id/active',
        async ({ params, body }) => {
          const account = await staffAccount(params.id)
          await system().setActive(account.id, body.active)
          if (!body.active) await system().deleteAllSessions(account.id)
          return { ...account, active: body.active }
        },
        { body: t.Object({ active: t.Boolean() }) },
      )
      .delete('/:id', async ({ params }) => {
        const account = await staffAccount(params.id)
        await system().deleteUser(account.id)
        return { ok: true }
      }),
  )
