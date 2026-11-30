import { Elysia } from 'elysia'
import { AppError } from '../errors'
import { SESSION_COOKIE, userFromToken } from '../services/auth'

/**
 * Route options added by this plugin:
 *   { auth: true }  -> must be logged in (adds `user`)
 *   { owner: true } -> must be the shop owner (adds `user`)
 */
export const guard = new Elysia({ name: 'guard' }).macro({
  auth: {
    async resolve({ cookie }) {
      const user = await userFromToken(cookie[SESSION_COOKIE]?.value)
      if (!user) throw new AppError(401, 'กรุณาเข้าสู่ระบบ')
      return { user }
    },
  },
  owner: {
    async resolve({ cookie }) {
      const user = await userFromToken(cookie[SESSION_COOKIE]?.value)
      if (!user) throw new AppError(401, 'กรุณาเข้าสู่ระบบ')
      if (user.role !== 'owner') throw new AppError(403, 'ส่วนนี้สำหรับเจ้าของร้านเท่านั้น')
      return { user }
    },
  },
})
