import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import { Cloud, Copy, Database, Download, Eye, EyeOff, FolderOpen, HardDrive, KeyRound, LockKeyhole, RefreshCw, Store, Trash2, Upload, UserPlus, UserRound, Users } from 'lucide-react'
import { Modal } from '../components/Modal'
import { RecoveryCodeBox } from '../components/RecoveryCode'
import { PromptPayQr } from '../components/PromptPayQr'
import { useToast } from '../components/Toast'
import { Badge, Button, Card, ErrorBox, Field, Input, Loading, Select, Toggle, cx } from '../components/ui'
import { api, call, downloadFile } from '../lib/api'
import { useAction, useLoad } from '../lib/hooks'
import { useSession } from '../lib/session'
import { thaiDateTime } from '../../shared/dates'
import { isValidPromptPayId } from '../../shared/promptpay'
import { RECEIPT_SIZES, type Account, type Settings as ShopSettings } from '../../shared/types'

export default function Settings() {
  const { user } = useSession()
  const { hash } = useLocation()
  // /settings#backup: scroll to that section, and again while the sections above it finish loading
  useEffect(() => {
    if (!hash) return
    let tries = 0
    let lastTop: number | null = null
    const timer = setInterval(() => {
      const target = document.getElementById(hash.slice(1))
      if (target) {
        const top = target.getBoundingClientRect().top
        if (lastTop === null || Math.abs(top - lastTop) > 4) target.scrollIntoView({ block: 'start' })
        lastTop = target.getBoundingClientRect().top
      }
      if (++tries > 25) clearInterval(timer)
    }, 100)
    return () => clearInterval(timer)
  }, [hash])
  const owner = user?.role === 'owner'
  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 lg:p-6">
      <h1 className="text-2xl font-bold">ตั้งค่า</h1>
      {owner ? (
        <>
          <ShopSection />
          <SalesSection />
          <StaffSection />
          <DatabaseSection />
          <BackupSection />
        </>
      ) : (
        <Card className="p-5 text-slate-600">บัญชีพนักงานเปลี่ยนได้เฉพาะรหัสผ่านของตัวเอง ส่วนการตั้งค่าร้านอื่น ๆ ให้เจ้าของร้านเป็นคนทำ</Card>
      )}
      <AccountSection />
    </div>
  )
}

function Section({ id, icon, title, children, description }: { id?: string; icon: React.ReactNode; title: string; description?: string; children: React.ReactNode }) {
  return (
    <Card className="scroll-mt-4 p-5" >
      <div id={id} className="mb-4 flex items-start gap-3">
        <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">{icon}</div>
        <div>
          <h2 className="text-lg font-semibold">{title}</h2>
          {description && <p className="text-sm text-slate-500">{description}</p>}
        </div>
      </div>
      {children}
    </Card>
  )
}

/** Saves one section of the shop settings */
function useSaveSettings() {
  const { setSettings } = useSession()
  const toast = useToast()
  const { busy, run } = useAction()
  const save = (request: () => Promise<ShopSettings>) =>
    run(async () => {
      try {
        setSettings(await request())
        toast.success('บันทึกแล้ว')
      } catch (err) {
        toast.error(err)
      }
    })
  return { busy, save }
}

// ------------------------------------------------------------------ shop
function ShopSection() {
  const { settings } = useSession()
  const [shop, setShop] = useState(settings?.shop)
  const { busy, save } = useSaveSettings()
  useEffect(() => setShop(settings?.shop), [settings?.shop])
  if (!shop) return null
  const set = (key: keyof typeof shop) => (e: { target: { value: string } }) => setShop({ ...shop, [key]: e.target.value })
  return (
    <Section icon={<Store className="size-5" />} title="ข้อมูลร้าน" description="แสดงบนหัวใบเสร็จและใบสรุปยอด">
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault()
          void save(() => call(api.settings.shop.put(shop)))
        }}
      >
        <Field label="ชื่อร้าน *">
          <Input value={shop.name} maxLength={120} required onChange={set('name')} />
        </Field>
        <Field label="สาขา">
          <Input value={shop.branch} maxLength={60} onChange={set('branch')} placeholder="เช่น สำนักงานใหญ่" />
        </Field>
        <Field label="ที่อยู่" className="sm:col-span-2">
          <textarea value={shop.address} maxLength={300} onChange={set('address')} rows={2} className="w-full rounded-xl border border-slate-300 px-3 py-2 outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15" />
        </Field>
        <Field label="เบอร์โทร">
          <Input value={shop.phone} maxLength={40} onChange={set('phone')} />
        </Field>
        <Field label="เลขประจำตัวผู้เสียภาษี">
          <Input value={shop.taxId} maxLength={20} onChange={set('taxId')} inputMode="numeric" />
        </Field>
        <Field label="ข้อความท้ายใบเสร็จ" className="sm:col-span-2">
          <Input value={shop.footer} maxLength={200} onChange={set('footer')} />
        </Field>
        <div className="sm:col-span-2">
          <Button type="submit" busy={busy}>
            บันทึกข้อมูลร้าน
          </Button>
        </div>
      </form>
    </Section>
  )
}

// ------------------------------------------------------------------ receipt, PromptPay, selling rules
function SalesSection() {
  const { settings } = useSession()
  const toast = useToast()
  const { busy, save } = useSaveSettings()
  const [receipt, setReceipt] = useState(settings?.receipt)
  const [promptpay, setPromptpay] = useState(settings?.payment.promptpay ?? '')
  const [pos, setPos] = useState(settings?.pos)
  useEffect(() => {
    setReceipt(settings?.receipt)
    setPromptpay(settings?.payment.promptpay ?? '')
    setPos(settings?.pos)
  }, [settings])
  if (!receipt || !pos) return null
  const digits = promptpay.replace(/\D/g, '')
  return (
    <Section icon={<KeyRound className="size-5" />} title="การขายและใบเสร็จ">
      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-4">
          <Field label="ขนาดใบเสร็จเริ่มต้น" hint="เปลี่ยนได้ทุกครั้งตอนพิมพ์">
            <Select value={receipt.size} onChange={(e) => setReceipt({ ...receipt, size: e.target.value as typeof receipt.size })}>
              {RECEIPT_SIZES.map((s) => (
                <option key={s} value={s}>
                  {s === '58mm' ? 'สลิปเครื่องพิมพ์ความร้อน 58 มม.' : s === '80mm' ? 'สลิปเครื่องพิมพ์ความร้อน 80 มม.' : `กระดาษ ${s}`}
                </option>
              ))}
            </Select>
          </Field>
          <Toggle checked={receipt.showCashier} onChange={(v) => setReceipt({ ...receipt, showCashier: v })} label="แสดงชื่อพนักงานบนใบเสร็จ" />
          <Toggle
            checked={pos.allowNegativeStock}
            onChange={(v) => setPos({ ...pos, allowNegativeStock: v })}
            label="ขายได้แม้สต็อกในระบบหมด (สต็อกติดลบ)"
          />
          <Toggle checked={pos.staffDiscount} onChange={(v) => setPos({ ...pos, staffDiscount: v })} label="ให้พนักงานใส่ส่วนลดท้ายบิลได้" />
          <Button
            busy={busy}
            onClick={() =>
              void save(async () => {
                await call(api.settings.receipt.put(receipt))
                return call(api.settings.pos.put(pos))
              })
            }
          >
            บันทึก
          </Button>
        </div>
        <div className="space-y-3">
          <Field label="เลขพร้อมเพย์สำหรับรับโอน" hint="เบอร์มือถือ หรือเลขบัตรประชาชน/เลขผู้เสียภาษี 13 หลัก · เว้นว่างถ้าไม่ใช้">
            <div className="flex gap-2">
              <Input value={promptpay} inputMode="numeric" maxLength={20} onChange={(e) => setPromptpay(e.target.value)} placeholder="08x-xxx-xxxx" />
              <Button
                busy={busy}
                onClick={() => {
                  if (digits && !isValidPromptPayId(digits)) return toast.error('เลขพร้อมเพย์ไม่ถูกต้อง')
                  void save(() => call(api.settings.payment.put({ promptpay: digits })))
                }}
              >
                บันทึก
              </Button>
            </div>
          </Field>
          {digits && isValidPromptPayId(digits) && (
            <div className="flex flex-col items-center rounded-xl bg-slate-50 p-3 text-center">
              <PromptPayQr id={digits} amount={100} size={140} />
              <p className="mt-1 text-xs text-slate-500">QR ตัวอย่าง 1 บาท: สแกนด้วยแอปธนาคารเพื่อตรวจว่าชื่อบัญชีถูกต้อง (ไม่ต้องกดโอน)</p>
            </div>
          )}
        </div>
      </div>
    </Section>
  )
}

// ------------------------------------------------------------------ staff accounts
function StaffSection() {
  const toast = useToast()
  const accounts = useLoad(() => call(api.users.get()), [])
  const { busy, run } = useAction()
  const [form, setForm] = useState({ name: '', username: '', password: '' })
  const [passwordFor, setPasswordFor] = useState<Account | null>(null)
  const [newPassword, setNewPassword] = useState('')

  const act = (action: () => Promise<unknown>, message: string) =>
    run(async () => {
      try {
        await action()
        toast.success(message)
        await accounts.reload()
        return true
      } catch (err) {
        toast.error(err)
        return false
      }
    })

  const closePassword = () => {
    setPasswordFor(null)
    setNewPassword('')
  }

  return (
    <Section id="staff" icon={<Users className="size-5" />} title="พนักงาน" description="ให้พนักงานมีชื่อผู้ใช้ของตัวเอง แทนการใช้รหัสของเจ้าของร้าน">
      <div className="mb-4 grid gap-3 rounded-xl bg-slate-50 p-4 text-sm text-slate-600 sm:grid-cols-2">
        <div>
          <p className="font-medium text-emerald-700">พนักงานทำได้</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            <li>ขายสินค้า รับเงิน พิมพ์บิล</li>
            <li>ดูบิลของวันนี้ (พิมพ์ซ้ำให้ลูกค้าได้)</li>
            <li>เปลี่ยนรหัสผ่านของตัวเอง</li>
          </ul>
        </div>
        <div>
          <p className="font-medium text-rose-700">พนักงานทำไม่ได้</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            <li>ดูยอดขายรวม กำไร และราคาทุน</li>
            <li>ยกเลิกบิล เพิ่มหรือแก้สินค้า แก้สต็อก</li>
            <li>ตั้งค่าร้าน สำรองหรือกู้คืนข้อมูล</li>
            <li>ให้ส่วนลด (เจ้าของร้านเปิดให้ได้ในหัวข้อ "การขายและใบเสร็จ")</li>
          </ul>
        </div>
      </div>

      {accounts.loading && !accounts.data ? (
        <Loading />
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {(accounts.data ?? []).map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-2 px-4 py-3">
              <div className="mr-auto min-w-40">
                <p className="font-medium">
                  {a.name} <span className="font-normal text-slate-500">({a.username})</span>
                </p>
                <p className="text-xs text-slate-500">{a.role === 'owner' ? 'เจ้าของร้าน' : 'พนักงาน'}</p>
              </div>
              {a.role === 'owner' ? (
                <Badge tone="violet">เจ้าของร้าน</Badge>
              ) : (
                <>
                  {a.active ? <Badge tone="green">ใช้งานได้</Badge> : <Badge tone="slate">ปิดใช้งานอยู่</Badge>}
                  <Button size="sm" variant="ghost" onClick={() => setPasswordFor(a)}>
                    ตั้งรหัสใหม่
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    busy={busy}
                    onClick={() => void act(() => call(api.users({ id: a.id }).active.post({ active: !a.active })), a.active ? `ปิดใช้งาน ${a.name} แล้ว` : `เปิดใช้งาน ${a.name} แล้ว`)}
                  >
                    {a.active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Trash2 className="size-4 text-rose-500" />}
                    title="ลบบัญชี"
                    onClick={() => {
                      if (confirm(`ลบบัญชี "${a.name}" ใช่ไหม? บิลที่เคยขายยังอยู่ครบ`)) void act(() => call(api.users({ id: a.id }).delete()), `ลบบัญชี ${a.name} แล้ว`)
                    }}
                  />
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      <form
        className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault()
          void act(() => call(api.users.post({ name: form.name, username: form.username.trim(), password: form.password })), `เพิ่มพนักงาน ${form.name} แล้ว`).then((ok) => {
            if (ok) setForm({ name: '', username: '', password: '' })
          })
        }}
      >
        <Field label="ชื่อพนักงาน">
          <Input value={form.name} maxLength={60} required onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="เช่น น้องเมย์" />
        </Field>
        <Field label="ชื่อผู้ใช้ (อังกฤษ/ตัวเลข)">
          <Input
            value={form.username}
            required
            pattern="[A-Za-z0-9._\-]{3,32}"
            title="3-32 ตัว ใช้ a-z 0-9 . _ -"
            onChange={(e) => setForm({ ...form, username: e.target.value })}
            placeholder="may"
          />
        </Field>
        <Field label="รหัสผ่าน (8 ตัวขึ้นไป)">
          <Input type="password" autoComplete="new-password" value={form.password} minLength={8} required onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </Field>
        <Button type="submit" busy={busy} icon={<UserPlus className="size-4" />}>
          เพิ่มพนักงาน
        </Button>
      </form>

      <Modal open={passwordFor !== null} onClose={closePassword} title={`ตั้งรหัสผ่านใหม่ให้ ${passwordFor?.name ?? ''}`}>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (!passwordFor) return
            void act(() => call(api.users({ id: passwordFor.id }).password.post({ password: newPassword })), `ตั้งรหัสใหม่ให้ ${passwordFor.name} แล้ว`).then((ok) => {
              if (ok) closePassword()
            })
          }}
        >
          <Field label="รหัสผ่านใหม่ (8 ตัวขึ้นไป)" hint="บอกรหัสนี้กับพนักงาน แล้วให้เขาเปลี่ยนเองได้ที่หน้า ตั้งค่า">
            <Input type="password" autoFocus autoComplete="new-password" value={newPassword} minLength={8} required onChange={(e) => setNewPassword(e.target.value)} />
          </Field>
          <div className="flex justify-end">
            <Button type="submit" busy={busy}>
              บันทึก
            </Button>
          </div>
        </form>
      </Modal>
    </Section>
  )
}

// ------------------------------------------------------------------ where the data is stored
function CopyPath({ label, path }: { label: string; path: string }) {
  const toast = useToast()
  return (
    <div>
      <p className="text-sm text-slate-500">{label}</p>
      <div className="mt-1 flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-lg bg-slate-100 px-3 py-2 text-sm" title={path}>
          {path}
        </code>
        <Button
          variant="outline"
          size="sm"
          icon={<Copy className="size-4" />}
          onClick={() => navigator.clipboard.writeText(path).then(() => toast.success('คัดลอกแล้ว'), () => toast.error('คัดลอกไม่ได้'))}
          title="คัดลอก"
        />
      </div>
    </div>
  )
}

function DatabaseSection() {
  const toast = useToast()
  const status = useLoad(() => call(api.database.get()), [])
  const [url, setUrl] = useState('')
  const [showUrl, setShowUrl] = useState(false)
  const [tested, setTested] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const { busy, run } = useAction()

  const act = (request: () => Promise<unknown>, message: string) =>
    run(async () => {
      try {
        const next = await request()
        if (next && typeof next === 'object' && 'mode' in next) status.setData(next as typeof status.data)
        toast.success(message)
        return true
      } catch (err) {
        toast.error(err)
        return false
      }
    })

  if (status.loading && !status.data) return <Loading />
  if (!status.data) return <ErrorBox message={status.error ?? ''} onRetry={status.reload} />
  const db = status.data
  const supabase = db.mode === 'supabase'

  return (
    <Section id="database" icon={<Database className="size-5" />} title="ที่เก็บข้อมูล" description="เลือกได้ว่าจะเก็บข้อมูลร้านไว้ในเครื่องนี้ หรือบน Supabase (PostgreSQL บนคลาวด์)">
      <div className={cx('flex flex-wrap items-center gap-3 rounded-xl px-4 py-3', db.connected ? 'bg-emerald-50' : 'bg-rose-50')}>
        {supabase ? <Cloud className="size-6 text-sky-600" /> : <HardDrive className="size-6 text-emerald-700" />}
        <div className="mr-auto">
          <p className="font-semibold">{supabase ? 'Supabase (ออนไลน์)' : 'ออฟไลน์ในเครื่องนี้'}</p>
          <p className="text-sm text-slate-600">
            {db.connected ? (db.counts ? `สินค้า ${db.counts.products} รายการ · บิล ${db.counts.sales} ใบ` : 'เชื่อมต่อแล้ว') : `เชื่อมต่อไม่ได้: ${db.error}`}
          </p>
        </div>
        {db.connected ? <Badge tone="green">ใช้งานอยู่</Badge> : <Badge tone="red">มีปัญหา</Badge>}
        {!db.connected && (
          <Button size="sm" variant="outline" icon={<RefreshCw className="size-4" />} busy={busy} onClick={() => void act(() => call(api.database.reconnect.post()), 'ลองเชื่อมต่อใหม่แล้ว')}>
            ลองใหม่
          </Button>
        )}
      </div>

      <div className="mt-5 grid gap-6 md:grid-cols-2">
        <div className="space-y-3">
          <h3 className="flex items-center gap-2 font-semibold">
            <HardDrive className="size-4" /> แบบออฟไลน์ (ไฟล์ในเครื่อง)
          </h3>
          <CopyPath label="ไฟล์ฐานข้อมูลร้าน (SQLite)" path={db.localFile} />
          <CopyPath label="โฟลเดอร์ไฟล์สำรองอัตโนมัติ" path={db.backupDir} />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" icon={<FolderOpen className="size-4" />} onClick={() => void call(api.database['open-folder'].post()).catch(toast.error)}>
              เปิดโฟลเดอร์ข้อมูล
            </Button>
            {supabase && (
              <Button size="sm" variant="secondary" busy={busy} onClick={() => void act(() => call(api.database['use-local'].post()), 'เปลี่ยนเป็นแบบออฟไลน์แล้ว')}>
                ใช้แบบออฟไลน์
              </Button>
            )}
          </div>
          <p className="text-xs text-slate-500">ไม่ต้องต่ออินเทอร์เน็ต เร็วที่สุด เหมาะกับร้านที่ใช้เครื่องเดียว อย่าลืมสำรองข้อมูลเป็นประจำ</p>
        </div>

        <div className="space-y-3">
          <h3 className="flex items-center gap-2 font-semibold">
            <Cloud className="size-4" /> Supabase (PostgreSQL)
          </h3>
          {db.supabase && (
            <p className="text-sm text-slate-600">
              ตั้งค่าไว้: <code className="text-xs">{db.supabase}</code>
            </p>
          )}
          <Field label="Connection string" hint="รหัสผ่านถูกเก็บไว้เฉพาะในเครื่องนี้ และจะไม่ถูกส่งกลับมาแสดงอีก">
            <div className="flex gap-2">
              <Input
                type={showUrl ? 'text' : 'password'}
                value={url}
                autoComplete="off"
                spellCheck={false}
                onChange={(e) => {
                  setUrl(e.target.value)
                  setTested(null)
                }}
                placeholder="postgresql://postgres.xxxx:รหัสผ่าน@aws-0-....pooler.supabase.com:5432/postgres"
                className="font-mono text-xs"
              />
              <Button variant="outline" icon={showUrl ? <EyeOff className="size-4" /> : <Eye className="size-4" />} onClick={() => setShowUrl(!showUrl)} title="แสดง/ซ่อน" />
            </div>
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              busy={busy}
              disabled={url.trim().length < 10}
              onClick={() =>
                void run(async () => {
                  try {
                    const result = await call(api.database.test.post({ url: url.trim() }))
                    setTested(`${result.version} · ${result.location}`)
                    toast.success('เชื่อมต่อได้')
                  } catch (err) {
                    setTested(null)
                    toast.error(err)
                  }
                })
              }
            >
              ทดสอบการเชื่อมต่อ
            </Button>
            <Button size="sm" busy={busy} disabled={url.trim().length < 10} onClick={() => setConfirming(true)}>
              เชื่อมต่อและใช้งาน
            </Button>
            {!supabase && db.supabase && (
              <Button size="sm" variant="secondary" busy={busy} onClick={() => void act(() => call(api.database['use-saved-supabase'].post()), 'ใช้ Supabase แล้ว')}>
                ใช้ Supabase ที่ตั้งไว้
              </Button>
            )}
            {!supabase && db.supabase && (
              <Button size="sm" variant="ghost" onClick={() => confirm('ลบ connection string ที่บันทึกไว้?') && void act(() => call(api.database['forget-supabase'].post()), 'ลบแล้ว')}>
                ลบที่บันทึกไว้
              </Button>
            )}
          </div>
          {tested && <p className="text-sm text-emerald-700">✓ {tested}</p>}
          <details className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
            <summary className="cursor-pointer font-medium text-slate-700">วิธีเอา connection string จาก Supabase</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li>สมัคร/เข้าสู่ระบบที่ supabase.com แล้วสร้าง Project (จดรหัสผ่านฐานข้อมูลไว้)</li>
              <li>ในหน้าโปรเจกต์ กดปุ่ม Connect ด้านบน</li>
              <li>
                เลือกแบบ <b>Session pooler</b> (ใช้ได้กับเน็ตบ้านทั่วไป) แล้วคัดลอก URI
              </li>
              <li>
                วางในช่องด้านบน แล้วเปลี่ยน <code>[YOUR-PASSWORD]</code> เป็นรหัสผ่านฐานข้อมูล
              </li>
              <li>กด "ทดสอบการเชื่อมต่อ" แล้ว "เชื่อมต่อและใช้งาน" ระบบจะสร้างตารางให้เอง</li>
            </ol>
          </details>
        </div>
      </div>

      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        title="เปลี่ยนไปใช้ Supabase"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              ยกเลิก
            </Button>
            <Button
              busy={busy}
              onClick={() =>
                void act(() => call(api.database['use-supabase'].post({ url: url.trim() })), 'เชื่อมต่อ Supabase แล้ว').then((ok) => {
                  if (ok) {
                    setConfirming(false)
                    setUrl('')
                  }
                })
              }
            >
              ยืนยัน
            </Button>
          </>
        }
      >
        <div className="space-y-2 text-slate-600">
          <p>ระบบจะสร้างตารางใน Supabase (ถ้ายังไม่มี) แล้วเริ่มใช้ข้อมูลจากที่นั่น</p>
          <p className="rounded-xl bg-amber-50 p-3 text-amber-900">
            ข้อมูลในเครื่องจะ<b>ไม่</b>ถูกย้ายไปเอง ถ้าต้องการย้าย: ดาวน์โหลดไฟล์สำรองก่อน → เชื่อมต่อ Supabase → อัปโหลดไฟล์สำรองในหัวข้อ "สำรองข้อมูล"
          </p>
          <p className="text-sm">ไฟล์ในเครื่องยังอยู่ครบ กลับมาใช้แบบออฟไลน์ได้ทุกเมื่อ</p>
        </div>
      </Modal>
    </Section>
  )
}

// ------------------------------------------------------------------ encrypted backups
function BackupSection() {
  const toast = useToast()
  const status = useLoad(() => call(api.backup.get()), [])
  const [exportOpen, setExportOpen] = useState(false)
  const [restoreOpen, setRestoreOpen] = useState(false)
  const [changeOpen, setChangeOpen] = useState(false)

  if (status.loading && !status.data) return <Loading />
  if (!status.data) return <ErrorBox message={status.error ?? ''} onRetry={status.reload} />
  const backup = status.data

  return (
    <Section id="backup" icon={<LockKeyhole className="size-5" />} title="สำรองข้อมูล (เข้ารหัส)" description="ดาวน์โหลดข้อมูลทั้งหมดเก็บไว้ และอัปโหลดกลับเพื่อกู้คืนหรือย้ายเครื่อง ใช้ได้ทั้งแบบออฟไลน์และ Supabase">
      {!backup.hasPassword ? (
        <SetBackupPassword onDone={status.reload} />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Button icon={<Download className="size-4" />} onClick={() => setExportOpen(true)}>
              ดาวน์โหลดไฟล์สำรองข้อมูล
            </Button>
            <Button variant="outline" icon={<Upload className="size-4" />} onClick={() => setRestoreOpen(true)}>
              อัปโหลดไฟล์สำรอง (กู้คืน)
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setChangeOpen(true)}>
              เปลี่ยนรหัสสำรองข้อมูล
            </Button>
          </div>
          <p className="text-sm text-slate-600">สำรองล่าสุด: {backup.lastBackupAt ? thaiDateTime(backup.lastBackupAt) : <span className="text-amber-700">ยังไม่เคยสำรอง</span>}</p>
        </div>
      )}

      <div className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
        <p className="font-medium text-slate-700">ความปลอดภัยของไฟล์สำรอง</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-5">
          <li>ข้อมูลทั้งหมดถูกเข้ารหัสด้วย AES-256-GCM ก่อนออกจากโปรแกรม เปิดอ่านด้วยโปรแกรมอื่นไม่ได้</li>
          <li>ต้องใส่รหัสทุกครั้งที่สำรองและกู้คืน โปรแกรมเดียวกันแต่รหัสไม่ตรงก็เปิดไม่ได้</li>
          <li>ไม่มีการเก็บรหัสในไฟล์ มีแค่ค่าตรวจสอบที่สร้างด้วย scrypt ซึ่งย้อนกลับเป็นรหัสไม่ได้ และถ้ามีใครแก้ไฟล์ ระบบจะตรวจเจอ</li>
          <li className="font-medium text-amber-800">ถ้าลืมรหัส จะเปิดไฟล์สำรองไม่ได้อีกเลย ไม่มีใครกู้ให้ได้ กรุณาจดรหัสเก็บไว้ในที่ปลอดภัย</li>
        </ul>
      </div>

      {backup.copies.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-slate-600">สำเนาอัตโนมัติก่อนกู้คืน ({backup.copies.length})</summary>
          <ul className="mt-2 divide-y divide-slate-100">
            {backup.copies.map((copy) => (
              <li key={copy.name} className="flex items-center gap-3 py-1.5">
                <span className="flex-1 truncate font-mono text-xs">{copy.name}</span>
                <span className="text-slate-500">{(copy.size / 1024).toFixed(0)} KB</span>
                <a className="text-brand-700 underline" href={`/api/backup/copies/${encodeURIComponent(copy.name)}`} download>
                  ดาวน์โหลด
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}

      <ExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        onDone={() => {
          setExportOpen(false)
          void status.reload()
          toast.success('ดาวน์โหลดไฟล์สำรองแล้ว เก็บไว้ในที่ปลอดภัย เช่น แฟลชไดรฟ์ หรือ Google Drive')
        }}
      />
      <RestoreDialog open={restoreOpen} onClose={() => setRestoreOpen(false)} />
      <ChangeBackupPassword open={changeOpen} onClose={() => setChangeOpen(false)} />
    </Section>
  )
}

function SetBackupPassword({ onDone }: { onDone: () => void }) {
  const toast = useToast()
  const { busy, run } = useAction()
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  return (
    <form
      className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault()
        if (password !== again) return toast.error('รหัสทั้งสองช่องไม่ตรงกัน')
        void run(async () => {
          try {
            await call(api.backup.password.post({ next: password }))
            toast.success('ตั้งรหัสสำรองข้อมูลแล้ว')
            onDone()
          } catch (err) {
            toast.error(err)
          }
        })
      }}
    >
      <p className="text-sm text-slate-600 sm:col-span-3">ตั้งรหัสสำหรับเข้ารหัสไฟล์สำรองก่อน: อย่างน้อย 10 ตัวอักษร ควรต่างจากรหัสเข้าระบบ แนะนำเป็นวลีที่จำง่ายแต่เดายาก เช่น ร้านป้าแดง@ตลาดใหม่2569</p>
      <Field label="รหัสสำรองข้อมูล">
        <Input type="password" autoComplete="new-password" value={password} minLength={10} required onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <Field label="ยืนยันรหัสอีกครั้ง">
        <Input type="password" autoComplete="new-password" value={again} minLength={10} required onChange={(e) => setAgain(e.target.value)} />
      </Field>
      <Button type="submit" busy={busy}>
        ตั้งรหัส
      </Button>
    </form>
  )
}

function ChangeBackupPassword({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast()
  const { busy, run } = useAction()
  const [forgot, setForgot] = useState(false)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  useEffect(() => {
    setForgot(false)
    setCurrent('')
    setNext('')
    setAgain('')
  }, [open])
  return (
    <Modal open={open} onClose={onClose} title="เปลี่ยนรหัสสำรองข้อมูล">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (next !== again) return toast.error('รหัสใหม่ทั้งสองช่องไม่ตรงกัน')
          void run(async () => {
            try {
              await call(api.backup.password.post(forgot ? { loginPassword: current, next } : { current, next }))
              toast.success('เปลี่ยนรหัสแล้ว ไฟล์สำรองเก่ายังเปิดด้วยรหัสเดิม')
              onClose()
            } catch (err) {
              toast.error(err)
            }
          })
        }}
      >
        <Field label={forgot ? 'รหัสผ่านเข้าระบบ (ใช้แทนรหัสสำรองเดิม)' : 'รหัสสำรองข้อมูลปัจจุบัน'}>
          <Input type="password" autoComplete="current-password" value={current} required onChange={(e) => setCurrent(e.target.value)} />
        </Field>
        {forgot ? (
          <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            ตั้งรหัสใหม่ได้สำหรับการสำรองครั้งต่อไป แต่ไฟล์สำรองที่ทำไว้ก่อนหน้ายังต้องใช้รหัสเดิมเปิด ถ้าจำรหัสเดิมไม่ได้ ไฟล์เหล่านั้นจะเปิดไม่ได้ ควรสำรองข้อมูลใหม่ทันทีหลังตั้งรหัส
          </p>
        ) : (
          <button type="button" onClick={() => setForgot(true)} className="text-sm text-brand-700 hover:underline">
            ลืมรหัสสำรองข้อมูลเดิม?
          </button>
        )}
        <Field label="รหัสใหม่ (อย่างน้อย 10 ตัวอักษร)">
          <Input type="password" autoComplete="new-password" value={next} minLength={10} required onChange={(e) => setNext(e.target.value)} />
        </Field>
        <Field label="ยืนยันรหัสใหม่">
          <Input type="password" autoComplete="new-password" value={again} minLength={10} required onChange={(e) => setAgain(e.target.value)} />
        </Field>
        {!forgot && <p className="text-sm text-slate-500">ไฟล์สำรองที่ทำไว้ก่อนหน้า ยังต้องเปิดด้วยรหัสเดิม</p>}
        <div className="flex justify-end">
          <Button type="submit" busy={busy}>
            เปลี่ยนรหัส
          </Button>
        </div>
      </form>
    </Modal>
  )
}

function ExportDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const { busy, run } = useAction()
  const [password, setPassword] = useState('')
  useEffect(() => setPassword(''), [open])
  const go = () =>
    run(async () => {
      try {
        await downloadFile('/api/backup/export', { password }, 'stock-backup.stkbak')
        onDone()
      } catch (err) {
        toast.error(err)
      }
    })
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="ดาวน์โหลดไฟล์สำรองข้อมูล"
      footer={
        <Button busy={busy} disabled={!password} icon={<Download className="size-4" />} onClick={() => void go()}>
          เข้ารหัสและดาวน์โหลด
        </Button>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (password) void go()
        }}
      >
        <Field label="ใส่รหัสสำรองข้อมูล" hint="ไฟล์จะถูกเข้ารหัสด้วยรหัสนี้ ใช้เวลาสักครู่">
          <Input type="password" autoFocus autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
      </form>
    </Modal>
  )
}

function RestoreDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast()
  const { busy, run } = useAction()
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [backedUp, setBackedUp] = useState(false)
  const [nowPassword, setNowPassword] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [password, setPassword] = useState('')
  const [result, setResult] = useState<{ safetyCopy: string; backupCreatedAt: string; counts: { products: number; sales: number; movements: number } } | null>(null)

  useEffect(() => {
    if (!open) return
    setStep(1)
    setBackedUp(false)
    setNowPassword('')
    setFile(null)
    setPassword('')
    setResult(null)
  }, [open])

  const backupNow = () =>
    run(async () => {
      try {
        await downloadFile('/api/backup/export', { password: nowPassword }, 'stock-backup.stkbak')
        setBackedUp(true)
        toast.success('สำรองข้อมูลปัจจุบันแล้ว')
      } catch (err) {
        toast.error(err)
      }
    })

  const restore = () =>
    run(async () => {
      if (!file) return
      try {
        setResult(await call(api.backup.import.post({ file, password, confirm: 'RESTORE' })))
        setStep(3)
      } catch (err) {
        toast.error(err)
      }
    })

  return (
    <Modal open={open} onClose={step === 3 ? () => window.location.reload() : onClose} size="lg" title="อัปโหลดไฟล์สำรอง (กู้คืนข้อมูล)">
      {step === 1 && (
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900">
            <p className="font-semibold">⚠️ สำรองข้อมูลปัจจุบันก่อนทุกครั้ง</p>
            <p className="mt-1 text-sm">การกู้คืนจะแทนที่ข้อมูลทั้งหมดในฐานข้อมูลที่ใช้อยู่ตอนนี้ (สินค้า สต็อก บิล ตั้งค่าร้าน) ด้วยข้อมูลจากไฟล์</p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Field label="รหัสสำรองข้อมูล (เพื่อสำรองข้อมูลปัจจุบัน)" className="min-w-60 flex-1">
              <Input type="password" value={nowPassword} onChange={(e) => setNowPassword(e.target.value)} autoComplete="current-password" />
            </Field>
            <Button variant="secondary" icon={<Download className="size-4" />} busy={busy} disabled={!nowPassword} onClick={() => void backupNow()}>
              สำรองข้อมูลตอนนี้
            </Button>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={backedUp} onChange={(e) => setBackedUp(e.target.checked)} className="size-4 accent-emerald-600" />
            ฉันสำรองข้อมูลปัจจุบันไว้แล้ว
          </label>
          <div className="flex justify-end">
            <Button disabled={!backedUp} onClick={() => setStep(2)}>
              ถัดไป
            </Button>
          </div>
        </div>
      )}
      {step === 2 && (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            void restore()
          }}
        >
          <Field label="ไฟล์สำรอง (.stkbak)">
            <input type="file" accept=".stkbak" required onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-slate-800 file:px-4 file:py-2 file:text-white" />
          </Field>
          <Field label="รหัสของไฟล์สำรองนี้">
            <Input type="password" value={password} required onChange={(e) => setPassword(e.target.value)} autoComplete="off" />
          </Field>
          <p className="text-sm text-slate-500">ก่อนเขียนทับ ระบบจะเก็บสำเนาข้อมูลปัจจุบันไว้ในโฟลเดอร์ backups ให้อีกชั้น (เข้ารหัสด้วยรหัสเดียวกับไฟล์นี้)</p>
          <div className="flex justify-between">
            <Button variant="ghost" onClick={() => setStep(1)}>
              ย้อนกลับ
            </Button>
            <Button type="submit" variant="danger" busy={busy} disabled={!file || !password} icon={<Upload className="size-4" />}>
              กู้คืนข้อมูลจากไฟล์นี้
            </Button>
          </div>
        </form>
      )}
      {step === 3 && result && (
        <div className="space-y-3">
          <p className="rounded-xl bg-emerald-50 p-4 font-semibold text-emerald-800">กู้คืนข้อมูลสำเร็จ</p>
          <ul className="space-y-1 text-slate-700">
            <li>ไฟล์สำรองสร้างเมื่อ {thaiDateTime(result.backupCreatedAt)}</li>
            <li>
              สินค้า {result.counts.products} รายการ · บิล {result.counts.sales} ใบ · ประวัติสต็อก {result.counts.movements} รายการ
            </li>
            <li className="text-sm text-slate-500">สำเนาข้อมูลก่อนกู้คืน: {result.safetyCopy}</li>
          </ul>
          <div className="flex justify-end">
            <Button onClick={() => window.location.reload()}>เสร็จสิ้น</Button>
          </div>
        </div>
      )}
    </Modal>
  )
}

// ------------------------------------------------------------------ login account
function AccountSection() {
  const { user, logout } = useSession()
  const toast = useToast()
  const { busy, run } = useAction()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  return (
    <Section id="account" icon={<UserRound className="size-5" />} title="บัญชีผู้ใช้" description={`${user?.name} (${user?.username}) · ${user?.role === 'owner' ? 'เจ้าของร้าน' : 'พนักงาน'}`}>
      <form
        className="grid gap-3 sm:grid-cols-3 sm:items-end"
        onSubmit={(e) => {
          e.preventDefault()
          if (next !== again) return toast.error('รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน')
          void run(async () => {
            try {
              await call(api.auth.password.post({ current, next }))
              toast.success('เปลี่ยนรหัสผ่านแล้ว อุปกรณ์อื่นที่เคยเข้าระบบถูกออกจากระบบแล้ว')
              setCurrent('')
              setNext('')
              setAgain('')
            } catch (err) {
              toast.error(err)
            }
          })
        }}
      >
        <Field label="รหัสผ่านปัจจุบัน">
          <Input type="password" autoComplete="current-password" value={current} required onChange={(e) => setCurrent(e.target.value)} />
        </Field>
        <Field label="รหัสผ่านใหม่">
          <Input type="password" autoComplete="new-password" value={next} minLength={8} required onChange={(e) => setNext(e.target.value)} />
        </Field>
        <Field label="ยืนยันรหัสผ่านใหม่">
          <Input type="password" autoComplete="new-password" value={again} minLength={8} required onChange={(e) => setAgain(e.target.value)} />
        </Field>
        <div className="flex gap-2 sm:col-span-3">
          <Button type="submit" busy={busy}>
            เปลี่ยนรหัสผ่าน
          </Button>
          <Button variant="outline" onClick={() => void logout()}>
            ออกจากระบบ
          </Button>
        </div>
      </form>
      {user?.role === 'owner' ? (
        <RecoverySettings />
      ) : (
        <p className="mt-4 text-sm text-slate-500">ลืมรหัสผ่าน: ให้เจ้าของร้านตั้งรหัสใหม่ให้ที่ ตั้งค่า &gt; พนักงาน</p>
      )}
    </Section>
  )
}

/** Recovery code for a forgotten login password: shows whether there is one and makes a new one */
function RecoverySettings() {
  const { auth, user, refreshAuth } = useSession()
  const toast = useToast()
  const { busy, run } = useAction()
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [code, setCode] = useState<string | null>(null)
  const ready = auth.status === 'ready' && auth.recoveryReady
  const close = () => {
    setOpen(false)
    setPassword('')
    if (code) void refreshAuth()
    setCode(null)
  }
  return (
    <div className={cx('mt-5 rounded-xl border p-4', ready ? 'border-slate-200' : 'border-amber-300 bg-amber-50')}>
      <div className="flex flex-wrap items-center gap-3">
        <KeyRound className={cx('size-5', ready ? 'text-emerald-600' : 'text-amber-700')} />
        <div className="mr-auto">
          <p className="font-medium">รหัสกู้คืน (ใช้ตอนลืมรหัสผ่าน)</p>
          <p className="text-sm text-slate-600">{ready ? 'มีรหัสกู้คืนแล้ว ถ้าทำหายให้สร้างใหม่ รหัสเดิมจะใช้ไม่ได้ทันที' : 'ยังไม่มีรหัสกู้คืน ถ้าลืมรหัสผ่านจะเข้าระบบไม่ได้ แนะนำให้สร้างไว้'}</p>
        </div>
        <Button variant={ready ? 'outline' : 'primary'} onClick={() => setOpen(true)}>
          {ready ? 'สร้างรหัสกู้คืนใหม่' : 'สร้างรหัสกู้คืน'}
        </Button>
      </div>
      <p className="mt-2 text-xs text-slate-500">ถ้าลืมทั้งรหัสผ่านและรหัสกู้คืน: ที่เครื่องที่ติดตั้งโปรแกรม ดับเบิลคลิก reset-password.bat (หรือ bun run reset-password) ข้อมูลร้านไม่หาย</p>
      <Modal open={open} onClose={close} title="รหัสกู้คืน">
        {code ? (
          <div className="space-y-4">
            <RecoveryCodeBox code={code} username={user?.username ?? ''} />
            <div className="flex justify-end">
              <Button onClick={close}>เก็บแล้ว ปิด</Button>
            </div>
          </div>
        ) : (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault()
              void run(async () => {
                try {
                  setCode((await call(api.auth['recovery-code'].post({ password }))).recoveryCode)
                } catch (err) {
                  toast.error(err)
                }
              })
            }}
          >
            <Field label="ยืนยันด้วยรหัสผ่านเข้าระบบ">
              <Input type="password" autoFocus autoComplete="current-password" value={password} required onChange={(e) => setPassword(e.target.value)} />
            </Field>
            {ready && <p className="text-sm text-amber-800">รหัสกู้คืนเดิมจะใช้ไม่ได้ทันที</p>}
            <div className="flex justify-end">
              <Button type="submit" busy={busy}>
                สร้างรหัส
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  )
}
