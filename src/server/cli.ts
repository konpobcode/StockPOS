// Password reset for when nobody can log in and the recovery code is lost too.
// It only works on the computer where the program and its data folder are:
//   double-click reset-password.bat   (next to stock-pos.exe)
//   stock-pos.exe reset-password
//   bun run reset-password            (from the source code)
// The shop data is not touched; only the login password and the recovery code change.
import { existsSync } from 'node:fs'
import { rename } from 'node:fs/promises'
import path from 'node:path'
import { DATA_DIR, DATA_ID, ensureDataDirs, PORT, SERVER_INFO_FILE, SYSTEM_DB_FILE } from './config'
import { setSystem, system } from './context'
import { SystemStore } from './db/system'
import { hashPassword, issueRecoveryCode, temporaryPassword } from './services/auth'

export async function resetPasswordCommand() {
  ensureDataDirs()
  setSystem(await SystemStore.open(SYSTEM_DB_FILE))
  const users = await system().listUsers()
  console.log(`\n  รีเซ็ตรหัสผ่าน Stock POS\n  โฟลเดอร์ข้อมูล: ${DATA_DIR}\n`)
  if (users.length === 0) {
    console.log('  ยังไม่มีบัญชีผู้ใช้ เปิดโปรแกรมแล้วตั้งค่าครั้งแรกได้เลย\n')
    return
  }
  for (const u of users) console.log(`  - ${u.username} (${u.name}, ${u.role === 'owner' ? 'เจ้าของร้าน' : 'พนักงาน'})`)

  const username = users.length === 1 ? users[0].username : (prompt('\n  พิมพ์ชื่อผู้ใช้ที่ต้องการรีเซ็ต แล้วกด Enter:') ?? '').trim().toLowerCase()
  const user = users.find((u) => u.username === username)
  if (!user) {
    console.log('\n  ไม่พบชื่อผู้ใช้นี้ ไม่มีอะไรถูกเปลี่ยน\n')
    process.exitCode = 1
    return
  }
  const answer = (prompt(`\n  ตั้งรหัสผ่านชั่วคราวใหม่ให้ "${user.username}" ใช่ไหม? พิมพ์ y แล้วกด Enter:`) ?? '').trim().toLowerCase()
  if (answer !== 'y') {
    console.log('\n  ยกเลิกแล้ว ไม่มีอะไรถูกเปลี่ยน\n')
    return
  }

  const password = temporaryPassword()
  await system().setPassword(user.id, await hashPassword(password))
  await system().deleteAllSessions(user.id)
  const recoveryCode = await issueRecoveryCode(user.id)
  console.log(`
  เรียบร้อย
    ชื่อผู้ใช้         ${user.username}
    รหัสผ่านชั่วคราว   ${password}
    รหัสกู้คืนใหม่      ${recoveryCode}

  1. เข้าสู่ระบบด้วยรหัสผ่านชั่วคราว แล้วเปลี่ยนรหัสผ่านที่ ตั้งค่า > บัญชีผู้ใช้
  2. จดรหัสกู้คืนเก็บไว้ ครั้งหน้าถ้าลืมรหัสผ่าน ใช้ที่หน้าเข้าสู่ระบบ > ลืมรหัสผ่าน
  (ทุกเครื่องที่เคยเข้าระบบด้วยบัญชีนี้ถูกออกจากระบบแล้ว)
`)
}

// ====================================================================== reset program
// Double-click reset-program.bat:
//   1  close the program and open it again (when it hangs or the page does not open)
//   2  wipe everything and start like a new install; the old data folder is renamed, not deleted

type RunningCopy = { pid: number; port: number }

/** The copy of the program that uses this data folder, if it is running. */
async function findRunningCopy(): Promise<RunningCopy | null> {
  const info = (await Bun.file(SERVER_INFO_FILE)
    .json()
    .catch(() => null)) as { port?: number } | null
  const ports = [...new Set([info?.port, PORT, 3000].filter((p): p is number => typeof p === 'number'))]
  for (const port of ports) {
    for (const scheme of ['http', 'https']) {
      try {
        const res = await fetch(`${scheme}://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(1500), tls: { rejectUnauthorized: false } })
        const health = (await res.json()) as { app?: string; pid?: number; dataId?: string }
        // same program AND same data folder, so another shop's copy is never touched
        if (health.app === 'stock-pos' && health.dataId === DATA_ID && Number.isInteger(health.pid)) return { pid: health.pid!, port }
      } catch {
        // nothing there
      }
    }
  }
  return null
}

async function closeRunningCopy(copy: RunningCopy): Promise<boolean> {
  if (process.platform === 'win32') Bun.spawnSync(['taskkill', '/PID', String(copy.pid), '/T', '/F'], { stdout: 'ignore', stderr: 'ignore' })
  else {
    try {
      process.kill(copy.pid, 'SIGTERM')
    } catch {
      // already closed
    }
  }
  for (let i = 0; i < 40; i++) {
    await Bun.sleep(250)
    if (!(await findRunningCopy())) return true
  }
  return false
}

/** Windows may keep files locked for a moment after the program closes, so try for a while */
async function moveFolder(from: string, to: string): Promise<boolean> {
  for (let i = 0; i < 20; i++) {
    try {
      await rename(from, to)
      return true
    } catch {
      await Bun.sleep(500)
    }
  }
  return false
}

function timestamp(date = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`
}

/** Returns true when the program should start afterwards (in this window). */
export async function resetProgramCommand(): Promise<boolean> {
  const running = await findRunningCopy()
  console.log(`
  ==================================================
    รีเซ็ตโปรแกรม Stock POS
  ==================================================
    โฟลเดอร์ข้อมูล: ${DATA_DIR}
    ตอนนี้โปรแกรม:  ${running ? `เปิดอยู่ (พอร์ต ${running.port})` : 'ไม่ได้เปิดอยู่'}

    1   ปิดแล้วเปิดโปรแกรมใหม่
        ใช้เมื่อโปรแกรมค้าง หรือหน้าเว็บเปิดไม่ขึ้น
        ข้อมูลอยู่ครบทุกอย่าง

    2   ล้างทุกอย่าง เริ่มใหม่เหมือนเพิ่งติดตั้ง
        สินค้า บิล บัญชีผู้ใช้ และการตั้งค่า จะหายไปจากโปรแกรม
        แต่ไม่ได้ลบทิ้งจริง ระบบย้ายไปเก็บไว้ในโฟลเดอร์ใหม่ เอากลับมาได้

    0   ยกเลิก
`)
  const choice = (prompt('  เลือก 1, 2 หรือ 0 แล้วกด Enter:') ?? '').trim()
  if (choice !== '1' && choice !== '2') {
    console.log('\n  ยกเลิกแล้ว ไม่มีอะไรเปลี่ยน\n')
    return false
  }
  if (choice === '2') {
    const word = (prompt('\n  ยืนยันการล้าง: พิมพ์คำว่า RESET (ตัวใหญ่) แล้วกด Enter:') ?? '').trim()
    if (word !== 'RESET') {
      console.log('\n  ยกเลิกแล้ว ไม่มีอะไรเปลี่ยน\n')
      return false
    }
  }

  if (running) {
    console.log('\n  กำลังปิดโปรแกรมที่เปิดอยู่...')
    if (!(await closeRunningCopy(running))) {
      console.log('  ปิดโปรแกรมเดิมไม่ได้ ให้ปิดหน้าต่างโปรแกรมเอง แล้วลองใหม่อีกครั้ง\n')
      process.exitCode = 1
      return false
    }
    console.log('  ปิดแล้ว')
  }

  if (choice === '2') {
    if (existsSync(DATA_DIR)) {
      const kept = `${DATA_DIR}-old-${timestamp()}`
      if (!(await moveFolder(DATA_DIR, kept))) {
        console.log('\n  ย้ายโฟลเดอร์ข้อมูลไม่ได้ (อาจมีโปรแกรมอื่นเปิดไฟล์อยู่) ไม่มีอะไรถูกเปลี่ยน ลองใหม่อีกครั้ง\n')
        process.exitCode = 1
        return false
      }
      console.log(`
  ล้างเรียบร้อย ข้อมูลเดิมเก็บไว้ที่:
    ${kept}

  ถ้าอยากได้ข้อมูลเดิมคืน: ปิดโปรแกรม ลบโฟลเดอร์ "${path.basename(DATA_DIR)}"
  แล้วเปลี่ยนชื่อ "${path.basename(kept)}" กลับเป็น "${path.basename(DATA_DIR)}"
  (ถ้าเคยใช้ Supabase ข้อมูลบน Supabase ไม่ได้ถูกลบ)`)
    } else {
      console.log('\n  ยังไม่มีข้อมูลให้ล้าง')
    }
  }

  console.log('\n  กำลังเปิดโปรแกรม... (ปิดหน้าต่างนี้ = ปิดโปรแกรม)\n')
  return true
}
