import { unlinkSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { app } from './app'
import { DATA_DIR, ensureDataDirs, HOST, IS_COMPILED, PORT, SERVER_INFO_FILE, SYSTEM_DB_FILE } from './config'
import { dbState, setSystem, system } from './context'
import { connectConfiguredDb } from './db/bootstrap'
import { SystemStore } from './db/system'
import { openBrowser } from './lib/desktop'

// HTTPS (optional): TLS_CERT and TLS_KEY point to a certificate, e.g. made with mkcert for the shop
// computer's IP. Needed for safe Wi-Fi use and for the camera scanner on tablets.
const tls = process.env.TLS_CERT && process.env.TLS_KEY ? { cert: Bun.file(process.env.TLS_CERT), key: Bun.file(process.env.TLS_KEY) } : undefined
const url = `${tls ? 'https' : 'http'}://localhost:${PORT}`

/** What a tablet on the same Wi-Fi types in, e.g. http://192.168.1.20:3000 (one per network card) */
function lanUrls(): string[] {
  const scheme = tls ? 'https' : 'http'
  const ips = Object.values(networkInterfaces())
    .flatMap((list) => list ?? [])
    .filter((address) => address.family === 'IPv4' && !address.internal)
    .map((address) => address.address)
  return ips.length ? ips.map((ip) => `${scheme}://${ip}:${PORT}`) : [`${scheme}://<IP เครื่องนี้>:${PORT}`]
}

// console tools (see cli.ts), started by the .bat files:
//   reset-password -> forgotten password
//   reset-program  -> close and reopen the program, or wipe everything and start fresh
if (process.argv.includes('reset-password')) {
  const { resetPasswordCommand } = await import('./cli')
  await resetPasswordCommand()
  process.exit()
}
if (process.argv.includes('reset-program')) {
  const { resetProgramCommand } = await import('./cli')
  if (!(await resetProgramCommand())) process.exit()
}

ensureDataDirs()
setSystem(await SystemStore.open(SYSTEM_DB_FILE))
await system().purgeExpiredSessions()
await connectConfiguredDb()

try {
  app.listen({ hostname: HOST, port: PORT, ...(tls ? { tls } : {}) })
} catch (err) {
  if ((err as { code?: string }).code === 'EADDRINUSE') {
    // already running (double-clicked twice): just show it
    console.log(`โปรแกรมเปิดอยู่แล้วที่ ${url}`)
    if ((IS_COMPILED || process.argv.includes('--open')) && process.env.OPEN_BROWSER !== '0') openBrowser(url)
    process.exit(0)
  }
  throw err
}

// tell the reset tool which process is the program
await Bun.write(SERVER_INFO_FILE, JSON.stringify({ pid: process.pid, port: PORT, startedAt: new Date().toISOString() }))
process.on('exit', () => {
  try {
    unlinkSync(SERVER_INFO_FILE)
  } catch {
    // already gone
  }
})
process.on('SIGINT', () => process.exit(0))
process.on('SIGTERM', () => process.exit(0))

const db = dbState()
console.log(`
  Stock POS พร้อมใช้งาน  ${url}
  ฐานข้อมูล: ${db.mode === 'local' ? 'ออฟไลน์ในเครื่อง' : 'Supabase'} ${db.error ? '(เชื่อมต่อไม่ได้: ' + db.error + ')' : db.location ?? ''}
  โฟลเดอร์ข้อมูล: ${DATA_DIR}
  ${HOST === '127.0.0.1' ? 'เปิดได้เฉพาะเครื่องนี้ (อยากให้แท็บเล็ตในวง Wi-Fi เดียวกันใช้ได้ ให้เปิดด้วย start-tablet.bat)' : `แท็บเล็ต/มือถือในวง Wi-Fi เดียวกัน เปิดเว็บ: ${lanUrls().join('  หรือ  ')}`}
`)
if (HOST !== '127.0.0.1' && !tls) {
  console.warn('  ⚠️  เปิดให้เครื่องอื่นเข้าแบบ http: ข้อมูลที่ส่งผ่าน Wi-Fi ไม่ได้เข้ารหัส ใช้ Wi-Fi ที่มีรหัสผ่านและไม่ให้ลูกค้าใช้ หรือตั้ง TLS_CERT/TLS_KEY')
}
// the program opens the shop page by itself (OPEN_BROWSER=0 turns it off, e.g. on a server)
if ((IS_COMPILED || process.argv.includes('--open')) && process.env.OPEN_BROWSER !== '0') openBrowser(url)
