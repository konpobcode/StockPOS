import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Printer, TrendingDown, TrendingUp } from 'lucide-react'
import { Card, ErrorBox, Input, Loading, Segmented, Select, cx, Button } from '../components/ui'
import { api, call } from '../lib/api'
import { useLoad } from '../lib/hooks'
import { useSession } from '../lib/session'
import { baht } from '../../shared/money'
import { localDate, thaiDate, thaiDateTime, thaiMonth, thaiYear } from '../../shared/dates'
import type { ProductSales, ReportPeriod, ReportPoint } from '../../shared/types'

export default function Reports() {
  const { settings } = useSession()
  const today = localDate()
  const [period, setPeriod] = useState<ReportPeriod>('day')
  const [day, setDay] = useState(today)
  const [month, setMonth] = useState(today.slice(0, 7))
  const [year, setYear] = useState(today.slice(0, 4))
  const value = period === 'day' ? day : period === 'month' ? month : year
  const report = useLoad(() => call(api.reports.summary.get({ query: { period, value } })), [period, value])
  const title = period === 'day' ? `ประจำวันที่ ${thaiDate(day)}` : period === 'month' ? `ประจำเดือน ${thaiMonth(month)}` : `ประจำปี ${thaiYear(year)}`
  const years = Array.from({ length: 6 }, (_, i) => String(Number(today.slice(0, 4)) - i))

  return (
    <div className="mx-auto max-w-6xl p-4 lg:p-6 print:max-w-none print:p-0">
      <style>{'@page { size: A4; margin: 12mm }'}</style>
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold">สรุปยอดขาย</h1>
          <p className="text-slate-500">{title}</p>
        </div>
        <Segmented
          value={period}
          onChange={setPeriod}
          options={[
            { value: 'day', label: 'รายวัน' },
            { value: 'month', label: 'รายเดือน' },
            { value: 'year', label: 'รายปี' },
          ]}
        />
        {period === 'day' && <Input type="date" value={day} max={today} onChange={(e) => e.target.value && setDay(e.target.value)} className="w-44" />}
        {period === 'month' && <Input type="month" value={month} max={today.slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} className="w-44" />}
        {period === 'year' && (
          <Select value={year} onChange={(e) => setYear(e.target.value)} className="w-36">
            {years.map((y) => (
              <option key={y} value={y}>
                {thaiYear(y)}
              </option>
            ))}
          </Select>
        )}
        <Button variant="secondary" icon={<Printer className="size-4" />} onClick={() => window.print()} disabled={!report.data}>
          พิมพ์ใบสรุป
        </Button>
      </div>

      {/* heading that only appears on paper */}
      <div className="hidden border-b-2 border-slate-800 pb-2 print:block">
        <p className="text-xl font-bold">{settings?.shop.name}</p>
        <p className="text-lg">รายงานสรุปยอดขาย {title}</p>
        <p className="text-xs text-slate-500">พิมพ์เมื่อ {thaiDateTime(new Date().toISOString())}</p>
      </div>

      {report.loading && !report.data ? (
        <Loading />
      ) : report.error || !report.data ? (
        <ErrorBox message={report.error ?? ''} onRetry={report.reload} />
      ) : (
        (() => {
          const { totals, series, best, worst } = report.data
          const margin = totals.revenue ? Math.round((totals.profit / totals.revenue) * 100) : 0
          return (
            <div className={cx('mt-4 space-y-4 transition-opacity', report.loading && 'opacity-60')}>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4">
                <Kpi label="ยอดขายสุทธิ" value={`฿${baht(totals.revenue)}`} big tone="brand" />
                <Kpi label="กำไรขั้นต้น" value={`฿${baht(totals.profit)}`} note={`${margin}% ของยอดขาย`} big tone={totals.profit < 0 ? 'red' : 'default'} />
                <Kpi label="จำนวนบิล" value={totals.bills.toLocaleString('th-TH')} note={`เฉลี่ย ฿${baht(totals.averageBill)} / บิล`} />
                <Kpi label="จำนวนชิ้นที่ขาย" value={totals.items.toLocaleString('th-TH')} />
                <Kpi label="เงินสด" value={`฿${baht(totals.cash)}`} />
                <Kpi label="เงินโอน / พร้อมเพย์" value={`฿${baht(totals.transfer)}`} />
                <Kpi label="ต้นทุนสินค้าที่ขาย" value={`฿${baht(totals.cost)}`} note={`ส่วนลดรวม ฿${baht(totals.discount)}`} />
                <Kpi label="บิลที่ยกเลิก" value={`${totals.voidBills} บิล`} note={`฿${baht(totals.voidAmount)} (ไม่นับในยอดขาย)`} tone={totals.voidBills ? 'red' : 'default'} />
              </div>

              <Card className="p-4 print:break-inside-avoid">
                <div className="mb-3 flex flex-wrap items-center gap-4 text-sm">
                  <h2 className="mr-auto font-semibold">{period === 'day' ? 'ยอดขายรายชั่วโมง (0-23 น.)' : period === 'month' ? 'ยอดขายรายวัน' : 'ยอดขายรายเดือน'}</h2>
                  <span className="flex items-center gap-1.5 text-slate-500">
                    <i className="size-3 rounded-sm bg-brand-200" /> ยอดขาย
                  </span>
                  <span className="flex items-center gap-1.5 text-slate-500">
                    <i className="size-3 rounded-sm bg-brand-600" /> กำไร
                  </span>
                </div>
                <BarChart points={series} period={period} />
              </Card>

              <div className="grid gap-4 lg:grid-cols-2 print:grid-cols-1">
                <ProductTable title="สินค้าขายดี" icon={<TrendingUp className="size-5 text-emerald-600" />} rows={best} empty="ยังไม่มียอดขาย" showProfit />
                <ProductTable title="สินค้าขายไม่ดี" icon={<TrendingDown className="size-5 text-rose-500" />} rows={worst} empty="ไม่มีสินค้า" showStock />
              </div>

              <Card className="flex flex-wrap items-center gap-x-8 gap-y-2 p-4 text-sm print:break-inside-avoid">
                <span>
                  มูลค่าสต็อกตอนนี้ (ตามทุน) <b className="tabular">฿{baht(report.data.stockValue)}</b>
                </span>
                <span>
                  สินค้าใกล้หมด <b>{report.data.lowStock}</b> รายการ{' '}
                  {report.data.lowStock > 0 && (
                    <Link to="/products" className="text-brand-700 underline print:hidden">
                      ดูรายการ
                    </Link>
                  )}
                </span>
                <span className="text-slate-400">ยอดขายรายสินค้าคิดก่อนหักส่วนลดท้ายบิล</span>
              </Card>
            </div>
          )
        })()
      )}
    </div>
  )
}

function Kpi({ label, value, note, big, tone = 'default' }: { label: string; value: string; note?: string; big?: boolean; tone?: 'default' | 'brand' | 'red' }) {
  return (
    <Card className={cx('p-4', tone === 'brand' && 'border-brand-200 bg-brand-50')}>
      <p className="text-sm text-slate-500">{label}</p>
      <p className={cx('font-bold tabular', big ? 'text-2xl' : 'text-xl', tone === 'brand' && 'text-brand-800', tone === 'red' && 'text-rose-600')}>{value}</p>
      {note && <p className="mt-0.5 text-xs text-slate-500">{note}</p>}
    </Card>
  )
}

function BarChart({ points, period }: { points: ReportPoint[]; period: ReportPeriod }) {
  const max = Math.max(...points.map((p) => p.revenue), 1)
  const every = points.length > 24 ? 3 : points.length > 12 ? 2 : 1
  return (
    <div>
      <div className="flex h-56 items-end gap-[2px] border-b border-slate-200 sm:gap-1">
        {points.map((p) => (
          <div key={p.key} className="flex h-full min-w-0 flex-1 flex-col justify-end" title={`${period === 'day' ? p.label + ':00 น.' : p.label} · ขาย ฿${baht(p.revenue)} · กำไร ฿${baht(p.profit)} · ${p.bills} บิล`}>
            <div className="relative w-full rounded-t bg-brand-200 transition-all hover:bg-brand-300" style={{ height: `${(p.revenue / max) * 100}%` }}>
              <div className="absolute inset-x-0 bottom-0 rounded-t bg-brand-600" style={{ height: p.revenue ? `${(Math.max(p.profit, 0) / p.revenue) * 100}%` : 0 }} />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-[2px] sm:gap-1">
        {points.map((p, i) => (
          <span key={p.key} className="min-w-0 flex-1 truncate text-center text-[10px] text-slate-400">
            {i % every === 0 ? p.label : ''}
          </span>
        ))}
      </div>
    </div>
  )
}

function ProductTable({ title, icon, rows, empty, showProfit, showStock }: { title: string; icon: ReactNode; rows: ProductSales[]; empty: string; showProfit?: boolean; showStock?: boolean }) {
  return (
    <Card className="overflow-hidden print:break-inside-avoid">
      <h2 className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 font-semibold">
        {icon}
        {title}
      </h2>
      {rows.length === 0 ? (
        <p className="py-8 text-center text-slate-400">{empty}</p>
      ) : (
        <table className="w-full text-sm">
          <thead className="text-left text-slate-500">
            <tr>
              <th className="w-8 px-4 py-2 font-medium">#</th>
              <th className="py-2 font-medium">สินค้า</th>
              <th className="px-3 py-2 text-right font-medium">ขายได้</th>
              <th className="px-3 py-2 text-right font-medium">ยอดขาย</th>
              {showProfit && <th className="px-4 py-2 text-right font-medium">กำไร</th>}
              {showStock && <th className="px-4 py-2 text-right font-medium">คงเหลือ</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r, i) => (
              <tr key={(r.productId ?? '') + i}>
                <td className="px-4 py-2 text-slate-400">{i + 1}</td>
                <td className="min-w-32 py-2 font-medium">{r.name}</td>
                <td className="px-3 py-2 text-right tabular">
                  {r.qty} {r.unit}
                </td>
                <td className="px-3 py-2 text-right tabular">{baht(r.revenue)}</td>
                {showProfit && <td className="px-4 py-2 text-right text-emerald-700 tabular">{baht(r.profit)}</td>}
                {showStock && <td className="px-4 py-2 text-right tabular">{r.stock ?? '-'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  )
}
