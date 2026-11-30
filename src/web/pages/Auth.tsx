import { useState, type ReactNode } from 'react'
import { ArrowLeft, KeyRound, LockKeyhole, Store } from 'lucide-react'
import { RecoveryCodeBox } from '../components/RecoveryCode'
import { useToast } from '../components/Toast'
import { Button, Field, Input } from '../components/ui'
import { api, call } from '../lib/api'
import { useAction } from '../lib/hooks'
import { useSession } from '../lib/session'

function AuthCard({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-gradient-to-br from-brand-700 via-brand-600 to-teal-500 p-4">
      <div className="w-full max-w-md rounded-3xl bg-white p-7 shadow-2xl">
        <div className="mb-6 flex items-center gap-3">
          <div className="grid size-12 place-items-center rounded-2xl bg-brand-600 text-white">
            <Store className="size-7" />
          </div>
          <div>
            <h1 className="text-xl font-bold">{title}</h1>
            <p className="text-sm text-slate-500">{subtitle}</p>
          </div>
        </div>
        {children}
      </div>
    </div>
  )
}

/** The code is shown once; the user confirms they kept it before going on */
function KeepCodeStep({ code, username, onDone }: { code: string; username: string; onDone: () => void }) {
  const [kept, setKept] = useState(false)
  return (
    <div className="space-y-4">
      <RecoveryCodeBox code={code} username={username} />
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" checked={kept} onChange={(e) => setKept(e.target.checked)} className="size-4 accent-emerald-600" />
        ฉันจด/บันทึกรหัสกู้คืนเก็บไว้แล้ว
      </label>
      <Button size="lg" className="w-full" disabled={!kept} onClick={onDone}>
        เข้าใช้งาน
      </Button>
    </div>
  )
}

export function Login() {
  const { refreshAuth } = useSession()
  const toast = useToast()
  const { busy, run } = useAction()
  const [mode, setMode] = useState<'login' | 'recover'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [again, setAgain] = useState('')
  const [newCode, setNewCode] = useState<string | null>(null)

  if (newCode) {
    return (
      <AuthCard title="ตั้งรหัสผ่านใหม่แล้ว" subtitle="นี่คือรหัสกู้คืนใหม่ (รหัสเดิมใช้ไม่ได้แล้ว)">
        <KeepCodeStep code={newCode} username={username.trim().toLowerCase()} onDone={() => void refreshAuth()} />
      </AuthCard>
    )
  }

  if (mode === 'recover') {
    return (
      <AuthCard title="ลืมรหัสผ่าน" subtitle="ใช้รหัสกู้คืนที่ได้ตอนสร้างบัญชี">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (password !== again) return toast.error('รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน')
            void run(async () => {
              try {
                const result = await call(api.auth.recover.post({ username, code, password }))
                setNewCode(result.recoveryCode)
              } catch (err) {
                toast.error(err)
              }
            })
          }}
        >
          <Field label="ชื่อผู้ใช้">
            <Input autoFocus autoComplete="username" value={username} required onChange={(e) => setUsername(e.target.value)} />
          </Field>
          <Field label="รหัสกู้คืน (16 ตัว)">
            <Input value={code} required autoComplete="off" spellCheck={false} placeholder="XXXX-XXXX-XXXX-XXXX" className="font-mono tracking-wider uppercase" onChange={(e) => setCode(e.target.value)} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="รหัสผ่านใหม่ (8 ตัวขึ้นไป)">
              <Input type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            <Field label="ยืนยันรหัสผ่านใหม่">
              <Input type="password" autoComplete="new-password" minLength={8} required value={again} onChange={(e) => setAgain(e.target.value)} />
            </Field>
          </div>
          <Button type="submit" size="lg" busy={busy} className="w-full" icon={<KeyRound className="size-5" />}>
            ตั้งรหัสผ่านใหม่
          </Button>
          <div className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
            <p className="font-medium text-slate-700">เป็นพนักงาน?</p>
            <p className="mb-2">ให้เจ้าของร้านตั้งรหัสใหม่ให้ที่ ตั้งค่า &gt; พนักงาน</p>
            <p className="font-medium text-slate-700">เจ้าของร้านที่ไม่มีรหัสกู้คืน?</p>
            <p>
              ที่เครื่องที่ติดตั้งโปรแกรม ให้ดับเบิลคลิก <b>reset-password.bat</b> (อยู่ข้าง stock-pos.exe) หรือรัน <code>bun run reset-password</code> จะได้รหัสผ่านชั่วคราว ข้อมูลร้านไม่หาย
            </p>
          </div>
          <button type="button" onClick={() => setMode('login')} className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
            <ArrowLeft className="size-4" /> กลับไปหน้าเข้าสู่ระบบ
          </button>
        </form>
      </AuthCard>
    )
  }

  return (
    <AuthCard title="Stock POS" subtitle="เข้าสู่ระบบเพื่อเริ่มขาย">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          void run(async () => {
            try {
              await call(api.auth.login.post({ username, password }))
              await refreshAuth()
            } catch (err) {
              toast.error(err)
            }
          })
        }}
      >
        <Field label="ชื่อผู้ใช้">
          <Input autoFocus autoComplete="username" value={username} required onChange={(e) => setUsername(e.target.value)} />
        </Field>
        <Field label="รหัสผ่าน">
          <Input type="password" autoComplete="current-password" value={password} required onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Button type="submit" size="lg" busy={busy} className="w-full" icon={<LockKeyhole className="size-5" />}>
          เข้าสู่ระบบ
        </Button>
        <button
          type="button"
          onClick={() => {
            setMode('recover')
            setPassword('')
          }}
          className="block w-full text-center text-sm text-brand-700 hover:underline"
        >
          ลืมรหัสผ่าน?
        </button>
      </form>
    </AuthCard>
  )
}

/** First start: create the owner account */
export function Setup() {
  const { refreshAuth } = useSession()
  const toast = useToast()
  const { busy, run } = useAction()
  const [form, setForm] = useState({ shopName: '', name: '', username: '', password: '', again: '' })
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null)
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value })

  if (recoveryCode) {
    return (
      <AuthCard title="บัญชีพร้อมแล้ว" subtitle="ขั้นสุดท้าย: เก็บรหัสกู้คืนไว้ใช้ตอนลืมรหัสผ่าน">
        <KeepCodeStep
          code={recoveryCode}
          username={form.username.trim().toLowerCase()}
          onDone={() => {
            void refreshAuth()
            toast.success('พร้อมใช้งานแล้ว')
          }}
        />
      </AuthCard>
    )
  }

  return (
    <AuthCard title="ยินดีต้อนรับสู่ Stock POS" subtitle="ตั้งค่าครั้งแรก: สร้างบัญชีเจ้าของร้าน">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (form.password !== form.again) return toast.error('รหัสผ่านทั้งสองช่องไม่ตรงกัน')
          void run(async () => {
            try {
              const result = await call(api.auth.setup.post({ shopName: form.shopName, name: form.name, username: form.username.trim(), password: form.password }))
              setRecoveryCode(result.recoveryCode)
            } catch (err) {
              toast.error(err)
            }
          })
        }}
      >
        <Field label="ชื่อร้าน">
          <Input autoFocus value={form.shopName} maxLength={120} required onChange={set('shopName')} placeholder="เช่น ร้านของชำป้าแดง" />
        </Field>
        <Field label="ชื่อของคุณ">
          <Input value={form.name} maxLength={60} required onChange={set('name')} placeholder="ชื่อที่จะแสดงบนใบเสร็จ" />
        </Field>
        <Field label="ชื่อผู้ใช้ (ภาษาอังกฤษ/ตัวเลข)">
          <Input value={form.username} autoComplete="username" required pattern="[A-Za-z0-9._\-]{3,32}" title="3-32 ตัว ใช้ a-z 0-9 . _ -" onChange={set('username')} placeholder="owner" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="รหัสผ่าน (8 ตัวขึ้นไป)">
            <Input type="password" autoComplete="new-password" minLength={8} required value={form.password} onChange={set('password')} />
          </Field>
          <Field label="ยืนยันรหัสผ่าน">
            <Input type="password" autoComplete="new-password" minLength={8} required value={form.again} onChange={set('again')} />
          </Field>
        </div>
        <Button type="submit" size="lg" busy={busy} className="w-full">
          สร้างบัญชี
        </Button>
        <p className="text-center text-xs text-slate-500">ข้อมูลเก็บในเครื่องนี้ (แบบออฟไลน์) เปลี่ยนไปใช้ Supabase ได้ในหน้าตั้งค่า</p>
      </form>
    </AuthCard>
  )
}
