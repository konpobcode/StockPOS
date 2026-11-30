import { useMemo } from 'react'
import { renderSVG } from 'uqr'
import { promptPayPayload } from '../../shared/promptpay'
import { baht } from '../../shared/money'

/** PromptPay QR with the amount filled in: the customer scans with any Thai banking app. */
export function PromptPayQr({ id, amount, size = 200 }: { id: string; amount: number; size?: number }) {
  const src = useMemo(() => {
    const svg = renderSVG(promptPayPayload(id, amount), { border: 2, ecc: 'M' })
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  }, [id, amount])
  const masked = id.length === 10 ? `${id.slice(0, 3)}-xxx-${id.slice(6)}` : `${id.slice(0, 4)}xxxxx${id.slice(-4)}`
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="rounded-t-lg bg-[#0e3d67] px-4 py-1 text-xs font-bold tracking-wide text-white">PromptPay · พร้อมเพย์</div>
      <img src={src} width={size} height={size} alt="QR พร้อมเพย์" className="rounded-lg border border-slate-200 bg-white" />
      <p className="text-sm text-slate-500">
        {masked} · <span className="font-semibold text-slate-800">฿{baht(amount)}</span>
      </p>
    </div>
  )
}
