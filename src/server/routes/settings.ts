import { readdir, stat } from 'node:fs/promises'
import path from 'node:path'
import { Elysia, t } from 'elysia'
import { BACKUP_DIR, DATA_DIR, LOCAL_DB_FILE, SYSTEM_DB_FILE } from '../config'
import { db, dbState, system } from '../context'
import { connectPostgres, describePostgresUrl, friendlyDbError, tableCounts } from '../db/database'
import { connectConfiguredDb, switchToLocal, switchToSupabase } from '../db/bootstrap'
import { AppError, badRequest, notFound } from '../errors'
import { BackupError } from '../lib/backup-crypto'
import { openFolder } from '../lib/desktop'
import { assertNotLocked, assertStrongPassword, clearFailures, hashPassword, recordFailure, verifyPassword } from '../services/auth'
import { backupFileName, createBackupFile, readBackupFile, restoreSnapshot, snapshotCounts, writeSafetyCopy, type Snapshot } from '../services/backup'
import { getSettings, saveSettings } from '../services/settings'
import { isValidPromptPayId } from '../../shared/promptpay'
import { checkLoginPassword } from './auth'
import { guard } from './guard'

const connectionString = t.String({ minLength: 10, maxLength: 1000 })

async function databaseStatus() {
  const state = dbState()
  const supabaseUrl = await system().getConfig('supabaseUrl')
  return {
    ...state,
    dataDir: DATA_DIR,
    localFile: LOCAL_DB_FILE,
    systemFile: SYSTEM_DB_FILE,
    backupDir: BACKUP_DIR,
    supabase: supabaseUrl ? describePostgresUrl(supabaseUrl) : null,
    counts: state.connected ? await tableCounts(db()).catch(() => null) : null,
  }
}

/** Checks the backup password against the hash saved on this computer. */
async function checkBackupPassword(userId: string, password: string) {
  const hash = await system().getConfig('backupPasswordHash')
  if (!hash) throw badRequest('กรุณาตั้งรหัสสำหรับสำรองข้อมูลก่อน')
  const key = `backup:${userId}`
  assertNotLocked(key)
  if (!(await verifyPassword(password, hash))) {
    recordFailure(key)
    throw badRequest('รหัสสำรองข้อมูลไม่ถูกต้อง')
  }
  clearFailures(key)
}

const download = (bytes: Uint8Array, name: string) =>
  new Response(new Uint8Array(bytes), {
    headers: {
      'content-type': 'application/octet-stream',
      'content-disposition': `attachment; filename="${name}"`,
      'cache-control': 'no-store',
    },
  })

export const settingsRoutes = new Elysia({ prefix: '/api' })
  .use(guard)
  // ------------------------------------------------------------------ shop settings
  .get('/settings', () => getSettings(db()), { auth: true })
  .guard({ owner: true }, (app) =>
    app
      .put('/settings/shop', ({ body }) => saveSettings(db(), 'shop', { ...body, name: body.name.trim() }), {
        body: t.Object({
          name: t.String({ minLength: 1, maxLength: 120 }),
          branch: t.String({ maxLength: 60 }),
          address: t.String({ maxLength: 300 }),
          phone: t.String({ maxLength: 40 }),
          taxId: t.String({ maxLength: 20 }),
          footer: t.String({ maxLength: 200 }),
        }),
      })
      .put('/settings/receipt', ({ body }) => saveSettings(db(), 'receipt', body), {
        body: t.Object({ size: t.Union([t.Literal('58mm'), t.Literal('80mm'), t.Literal('A5'), t.Literal('A4')]), showCashier: t.Boolean() }),
      })
      .put(
        '/settings/payment',
        ({ body }) => {
          const promptpay = body.promptpay.replace(/\D/g, '')
          if (promptpay && !isValidPromptPayId(promptpay)) throw badRequest('เลขพร้อมเพย์ต้องเป็นเบอร์มือถือ 10 หลัก หรือเลขบัตร/เลขผู้เสียภาษี 13 หลัก')
          return saveSettings(db(), 'payment', { promptpay })
        },
        { body: t.Object({ promptpay: t.String({ maxLength: 30 }) }) },
      )
      .put('/settings/pos', ({ body }) => saveSettings(db(), 'pos', body), {
        body: t.Object({ allowNegativeStock: t.Boolean(), staffDiscount: t.Boolean() }),
      })

      // ---------------------------------------------------------------- where the data lives
      .get('/database', () => databaseStatus())
      .post(
        '/database/test',
        async ({ body }) => {
          let sql
          try {
            sql = connectPostgres(body.url)
          } catch (err) {
            throw badRequest((err as Error).message)
          }
          try {
            const [row] = await sql`SELECT version() AS version`
            return { location: describePostgresUrl(body.url), version: String(row.version).split(' ').slice(0, 2).join(' ') }
          } catch (err) {
            throw badRequest(friendlyDbError(err))
          } finally {
            await sql.close().catch(() => {})
          }
        },
        { body: t.Object({ url: connectionString }) },
      )
      .post(
        '/database/use-supabase',
        async ({ body }) => {
          try {
            await switchToSupabase(body.url)
          } catch (err) {
            throw badRequest(friendlyDbError(err))
          }
          return databaseStatus()
        },
        { body: t.Object({ url: connectionString }) },
      )
      .post('/database/use-saved-supabase', async () => {
        const url = await system().getConfig('supabaseUrl')
        if (!url) throw badRequest('ยังไม่ได้ตั้งค่า Supabase')
        try {
          await switchToSupabase(url)
        } catch (err) {
          throw badRequest(friendlyDbError(err))
        }
        return databaseStatus()
      })
      .post('/database/use-local', async () => {
        await switchToLocal()
        return databaseStatus()
      })
      .post('/database/reconnect', async () => {
        await connectConfiguredDb()
        return databaseStatus()
      })
      .post('/database/forget-supabase', async () => {
        if (dbState().mode === 'supabase') throw badRequest('กำลังใช้ Supabase อยู่ เปลี่ยนไปใช้แบบออฟไลน์ก่อน')
        await system().deleteConfig('supabaseUrl')
        return databaseStatus()
      })
      .post('/database/open-folder', () => {
        openFolder(DATA_DIR)
        return { ok: true }
      })

      // ---------------------------------------------------------------- encrypted backups
      .get('/backup', async () => {
        const files = await readdir(BACKUP_DIR).catch(() => [] as string[])
        const copies = await Promise.all(
          files
            .filter((name) => name.endsWith('.stkbak'))
            .map(async (name) => {
              const info = await stat(path.join(BACKUP_DIR, name))
              return { name, size: info.size, createdAt: info.mtime.toISOString() }
            }),
        )
        copies.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        return {
          hasPassword: (await system().getConfig('backupPasswordHash')) !== null,
          lastBackupAt: await system().getConfig('lastBackupAt'),
          folder: BACKUP_DIR,
          copies: copies.slice(0, 30),
        }
      })
      .post(
        '/backup/password',
        async ({ body, user }) => {
          const current = await system().getConfig('backupPasswordHash')
          if (current) {
            if (body.loginPassword !== undefined) {
              // forgot the backup password: the login password allows a new one.
              // Backups made before still need the old password.
              await checkLoginPassword(user.id, body.loginPassword)
            } else {
              const key = `backup:${user.id}`
              assertNotLocked(key)
              if (!body.current || !(await verifyPassword(body.current, current))) {
                recordFailure(key)
                throw badRequest('รหัสสำรองข้อมูลเดิมไม่ถูกต้อง')
              }
              clearFailures(key)
            }
          }
          assertStrongPassword(body.next, 10)
          await system().setConfig('backupPasswordHash', await hashPassword(body.next))
          return { ok: true }
        },
        {
          body: t.Object({
            current: t.Optional(t.String({ maxLength: 128 })),
            loginPassword: t.Optional(t.String({ maxLength: 128 })),
            next: t.String({ minLength: 8, maxLength: 128 }),
          }),
        },
      )
      .post(
        '/backup/export',
        async ({ body, user }) => {
          await checkBackupPassword(user.id, body.password)
          const file = await createBackupFile(db(), body.password)
          await system().setConfig('lastBackupAt', new Date().toISOString())
          return download(file, backupFileName('stock-backup'))
        },
        { body: t.Object({ password: t.String({ maxLength: 128 }) }) },
      )
      .get('/backup/copies/:name', async ({ params }) => {
        // only plain file names from the backups folder
        if (!/^[\w.-]+\.stkbak$/.test(params.name)) throw notFound('ไม่พบไฟล์')
        const file = Bun.file(path.join(BACKUP_DIR, params.name))
        if (!(await file.exists())) throw notFound('ไม่พบไฟล์')
        return download(new Uint8Array(await file.arrayBuffer()), params.name)
      })
      .post(
        '/backup/import',
        async ({ body, user }) => {
          if (body.confirm !== 'RESTORE') throw badRequest('กรุณายืนยันว่าได้สำรองข้อมูลล่าสุดไว้แล้ว')
          const key = `restore:${user.id}`
          assertNotLocked(key)
          let snapshot: Snapshot
          try {
            snapshot = await readBackupFile(new Uint8Array(await body.file.arrayBuffer()), body.password)
          } catch (err) {
            if (err instanceof BackupError) {
              if (err.reason === 'wrong-password') recordFailure(key)
              throw new AppError(400, err.message)
            }
            throw err
          }
          clearFailures(key)
          // a copy of the data as it is now, encrypted with the same password, in case this was a mistake
          const safetyCopy = await writeSafetyCopy(db(), body.password, BACKUP_DIR)
          await restoreSnapshot(db(), snapshot)
          if (!(await system().getConfig('backupPasswordHash'))) {
            await system().setConfig('backupPasswordHash', await hashPassword(body.password))
          }
          return { safetyCopy, backupCreatedAt: snapshot.createdAt, counts: snapshotCounts(snapshot) }
        },
        {
          body: t.Object({
            file: t.File({ maxSize: '200m' }),
            password: t.String({ maxLength: 128 }),
            confirm: t.String({ maxLength: 20 }),
          }),
        },
      ),
  )
