import { useState } from 'react'
import { useNavigate } from 'react-router'
import { ReceiptText, Search } from 'lucide-react'
import { Badge, Card, ErrorBox, Input, Loading, Segmented } from '../components/ui'
import { api, call } from '../lib/api'
import { useLoad } from '../lib/hooks'
import { useSession } from '../lib/session'
import { baht } from '../../shared/money'
import { localDate, SHOP_TIME_ZONE, thaiDate } from '../../shared/dates'

const METHOD = { cash: 'เงินสด', transfer: 'โอน', mixed: 'สด+โอน' }
const time = (iso: string) => new Date(iso).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: SHOP_TIME_ZONE })

export default function Bills() {
  const navigate = useNavigate()
  // staff see today's bills only and no sales totals (the server enforces it too)
  const owner = useSession().user?.role === 'owner'
  const [day, setDay] = useState(localDate())
  const [status, setStatus] = useState<'all' | 'paid' | 'void'>('all')
  const [q, setQ] = useState('')
  const bills = useLoad(() => {
    const query: { from: string; status?: 'paid' | 'void'; q?: string } = { from: day }
    if (status !== 'all') query.status = status
    if (q.trim()) query.q = q.trim()
    return call(api.sales.get({ query }))
  }, [day, status, q])

  const paid = (bills.data ?? []).filter((s) => s.status === 'paid')
  const total = paid.reduce((sum, s) => sum + s.total, 0)

  return (
    <div className="mx-auto max-w-5xl p-4 lg:p-6">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold">บิลขาย</h1>
          <p className="text-slate-500">{owner ? thaiDate(day) : `บิลของวันนี้ ${thaiDate(day)}`}</p>
        </div>
        {owner && <Input type="date" value={day} max={localDate()} onChange={(e) => e.target.value && setDay(e.target.value)} className="w-44" />}
        <Segmented
          value={status}
          onChange={setStatus}
          options={[
            { value: 'all', label: 'ทั้งหมด' },
            { value: 'paid', label: 'ชำระแล้ว' },
            { value: 'void', label: 'ยกเลิก' },
          ]}
        />
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="เลขที่บิล" className="w-40 pl-9" />
        </div>
      </div>

      {owner && (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Card className="p-4">
            <p className="text-sm text-slate-500">ยอดขายวันนี้</p>
            <p className="text-2xl font-bold tabular">฿{baht(total)}</p>
          </Card>
          <Card className="p-4">
            <p className="text-sm text-slate-500">จำนวนบิล</p>
            <p className="text-2xl font-bold tabular">{paid.length}</p>
          </Card>
        </div>
      )}

      <Card className="mt-4 overflow-hidden">
        {bills.loading && !bills.data ? (
          <Loading />
        ) : bills.error ? (
          <ErrorBox message={bills.error} onRetry={bills.reload} />
        ) : bills.data!.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-14 text-slate-400">
            <ReceiptText className="size-10" />
            ไม่มีบิลในวันนี้
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">เวลา</th>
                  <th className="px-4 py-2.5 font-medium">เลขที่บิล</th>
                  <th className="px-4 py-2.5 text-right font-medium">ชิ้น</th>
                  <th className="px-4 py-2.5 text-right font-medium">ยอดสุทธิ</th>
                  <th className="px-4 py-2.5 font-medium">ชำระ</th>
                  <th className="px-4 py-2.5 font-medium">พนักงาน</th>
                  <th className="px-4 py-2.5 font-medium">สถานะ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bills.data!.map((s) => (
                  <tr key={s.id} onClick={() => navigate(`/bills/${s.id}`)} className="cursor-pointer hover:bg-brand-50/50">
                    <td className="px-4 py-2.5 tabular">{time(s.createdAt)}</td>
                    <td className="px-4 py-2.5 font-medium tabular">{s.billNo}</td>
                    <td className="px-4 py-2.5 text-right tabular">{s.itemCount}</td>
                    <td className={'px-4 py-2.5 text-right font-semibold tabular ' + (s.status === 'void' ? 'text-slate-400 line-through' : '')}>{baht(s.total)}</td>
                    <td className="px-4 py-2.5">
                      <Badge tone={s.method === 'cash' ? 'green' : s.method === 'transfer' ? 'blue' : 'violet'}>{METHOD[s.method]}</Badge>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{s.cashier}</td>
                    <td className="px-4 py-2.5">{s.status === 'void' ? <Badge tone="red">ยกเลิก</Badge> : <Badge tone="slate">ชำระแล้ว</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
