import { useEffect, useState } from 'react'
import { NavLink, Outlet, Link } from 'react-router'
import { ChartColumn, KeyRound, LogOut, Package, ReceiptText, Settings, ShieldAlert, ShoppingCart, Store } from 'lucide-react'
import { api, call } from '../lib/api'
import { useSession } from '../lib/session'
import { cx } from './ui'

// ownerOnly: hidden from staff accounts (the server refuses them anyway)
const NAV = [
  { to: '/', label: 'ขายสินค้า', icon: ShoppingCart, end: true },
  { to: '/bills', label: 'บิลขาย', icon: ReceiptText },
  { to: '/products', label: 'สินค้า/สต็อก', icon: Package, ownerOnly: true },
  { to: '/reports', label: 'สรุปยอด', icon: ChartColumn, ownerOnly: true },
  { to: '/settings', label: 'ตั้งค่า', icon: Settings },
]

/** Reminds the owner when the last encrypted backup is older than 7 days */
function BackupReminder() {
  const { user } = useSession()
  const [days, setDays] = useState<number | null>(null)
  useEffect(() => {
    if (user?.role !== 'owner') return
    call(api.backup.get())
      .then((status) => {
        const last = status.lastBackupAt ? Date.parse(status.lastBackupAt) : 0
        const age = Math.floor((Date.now() - last) / 86_400_000)
        setDays(age >= 7 ? age : null)
      })
      .catch(() => {})
  }, [user])
  if (days === null) return null
  return (
    <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 print:hidden">
      <ShieldAlert className="size-4 shrink-0" />
      <span>{days > 10000 ? 'ยังไม่เคยสำรองข้อมูล' : `ไม่ได้สำรองข้อมูลมา ${days} วัน`} ควรสำรองไว้อย่างน้อยสัปดาห์ละครั้ง</span>
      <Link to="/settings#backup" className="ml-auto font-semibold underline" onClick={() => setDays(null)}>
        สำรองตอนนี้
      </Link>
    </div>
  )
}

/** Accounts made before recovery codes existed (or that never saved one) get a reminder */
function RecoveryReminder() {
  const { auth } = useSession()
  const [hidden, setHidden] = useState(false)
  if (hidden || auth.status !== 'ready' || auth.recoveryReady) return null
  return (
    <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 print:hidden">
      <KeyRound className="size-4 shrink-0" />
      <span>ยังไม่มีรหัสกู้คืน ถ้าลืมรหัสผ่านจะเข้าระบบไม่ได้</span>
      <Link to="/settings#account" className="ml-auto font-semibold underline" onClick={() => setHidden(true)}>
        สร้างรหัสกู้คืน
      </Link>
    </div>
  )
}

export default function Layout() {
  const { user, settings, logout } = useSession()
  return (
    <div className="flex h-dvh flex-col lg:flex-row print:block print:h-auto">
      {/* side bar on computers, bottom bar on phones */}
      <aside className="order-last flex shrink-0 border-t border-slate-200 bg-white lg:order-first lg:w-24 lg:flex-col lg:border-t-0 lg:border-r print:hidden">
        <div className="hidden flex-col items-center gap-1 px-2 py-4 lg:flex">
          <div className="grid size-11 place-items-center rounded-2xl bg-brand-600 text-white shadow">
            <Store className="size-6" />
          </div>
          <p className="mt-1 line-clamp-2 text-center text-[11px] leading-tight font-semibold text-slate-700">{settings?.shop.name ?? ''}</p>
        </div>
        <nav className="flex flex-1 justify-around lg:flex-col lg:justify-start lg:gap-1 lg:px-2">
          {NAV.filter((item) => !item.ownerOnly || user?.role === 'owner').map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cx(
                  'flex flex-1 flex-col items-center gap-1 rounded-xl px-1 py-2 text-[11px] font-medium transition lg:flex-none lg:py-3',
                  isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800',
                )
              }
            >
              <Icon className="size-5" />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="hidden flex-col items-center gap-1 p-2 pb-4 lg:flex">
          <span className="max-w-full truncate text-[11px] text-slate-500" title={user?.name}>
            {user?.name}
            {user?.role === 'staff' && <span className="block text-center text-[10px] text-slate-400">พนักงาน</span>}
          </span>
          <button onClick={() => void logout()} className="flex flex-col items-center gap-1 rounded-xl px-2 py-2 text-[11px] text-slate-500 hover:bg-rose-50 hover:text-rose-600">
            <LogOut className="size-5" />
            ออกจากระบบ
          </button>
        </div>
      </aside>
      <main className="flex min-h-0 min-w-0 flex-1 flex-col print:block">
        <RecoveryReminder />
        <BackupReminder />
        <div className="min-h-0 flex-1 overflow-y-auto print:overflow-visible">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
