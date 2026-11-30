import { Elysia } from 'elysia'
// Bun bundles the React app from this HTML file (on the fly in dev, into the .exe when built)
import webApp from '../web/index.html'
import { DATA_ID } from './config'
import { AppError } from './errors'
import { isAllowedHost, isSameOrigin } from './lib/request-guard'
import { authRoutes } from './routes/auth'
import { productRoutes } from './routes/products'
import { saleRoutes } from './routes/sales'
import { settingsRoutes } from './routes/settings'
import { userRoutes } from './routes/users'

export const app = new Elysia({ serve: { maxRequestBodySize: 256 * 1024 * 1024 } })
  // Pages of the web app, registered before any hook so Bun serves them directly
  // (bundled once, cached). React Router shows the right screen in the browser.
  .get('/', webApp)
  .get('/login', webApp)
  .get('/setup', webApp)
  .get('/bills', webApp)
  .get('/bills/:id', webApp)
  .get('/products', webApp)
  .get('/reports', webApp)
  .get('/settings', webApp)
  .error({ APP: AppError })
  .onError(({ code, error, set }) => {
    if (code === 'APP') {
      set.status = error.status
      return { message: error.message }
    }
    if (code === 'VALIDATION') {
      set.status = 400
      const first = error.all[0] as { path?: string } | undefined
      return { message: 'ข้อมูลไม่ถูกต้อง' + (first?.path ? ` (${first.path.replace(/^\//, '')})` : '') }
    }
    if (code === 'NOT_FOUND') {
      set.status = 404
      return { message: 'ไม่พบสิ่งที่ต้องการ' }
    }
    if (code === 'PARSE') {
      set.status = 400
      return { message: 'อ่านข้อมูลที่ส่งมาไม่ได้' }
    }
    console.error(error)
    set.status = 500
    return { message: 'เกิดข้อผิดพลาดในระบบ ลองใหม่อีกครั้ง' }
  })
  .onBeforeHandle(({ request, set }) => {
    // (onBeforeHandle, not onRequest: an onRequest hook would stop Bun from serving the pages directly)
    // 1. only addresses of this computer / the shop network, never an internet domain (DNS rebinding)
    if (!isAllowedHost(request.url)) {
      set.status = 403
      return { message: 'ไม่อนุญาตให้เข้าผ่านที่อยู่นี้ (ตั้ง ALLOWED_HOSTS ถ้าต้องการใช้ชื่อโดเมนเอง)' }
    }
    // 2. another website can't make the browser change anything here: cookies are SameSite=Strict,
    //    and write requests from a different origin are refused
    if (request.method !== 'GET' && request.method !== 'HEAD' && !isSameOrigin(request.headers.get('origin'), request.url)) {
      set.status = 403
      return { message: 'ไม่อนุญาต' }
    }
  })
  .onAfterHandle(({ set }) => {
    set.headers['x-content-type-options'] = 'nosniff'
    set.headers['x-frame-options'] = 'DENY'
    set.headers['referrer-policy'] = 'no-referrer'
    set.headers['cache-control'] ??= 'no-store'
  })
  .use(authRoutes)
  .use(productRoutes)
  .use(saleRoutes)
  .use(settingsRoutes)
  .use(userRoutes)
  // lets the reset tool check that this program (for this data folder) is running
  .get('/api/health', () => ({ app: 'stock-pos', pid: process.pid, dataId: DATA_ID }))

export type App = typeof app
