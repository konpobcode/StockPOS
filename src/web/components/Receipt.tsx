// Bill layouts: 58 mm / 80 mm thermal slips and A5 / A4 paper receipts.
import type { CSSProperties, ReactNode } from 'react'
import { baht, thaiBahtText } from '../../shared/money'
import { thaiDateTime } from '../../shared/dates'
import type { ReceiptSize, Sale, Settings } from '../../shared/types'

const METHOD_LABEL = { cash: 'เงินสด', transfer: 'โอน / พร้อมเพย์', mixed: 'เงินสด + โอน' }

export function Receipt({ sale, settings, size }: { sale: Sale; settings: Settings; size: ReceiptSize }) {
  return size === '58mm' || size === '80mm' ? <Slip sale={sale} settings={settings} narrow={size === '58mm'} /> : <PaperReceipt sale={sale} settings={settings} a4={size === 'A4'} />
}

/** Sets the printed page size for the chosen layout */
export function PrintPageSize({ size }: { size: ReceiptSize }) {
  const css = size === 'A4' ? '@page { size: A4; margin: 12mm }' : size === 'A5' ? '@page { size: A5; margin: 9mm }' : '@page { margin: 2mm }'
  return <style>{css}</style>
}

function Row({ left, right, style }: { left: ReactNode; right: ReactNode; style?: CSSProperties }) {
  return (
    <div style={style} className="flex justify-between gap-2">
      <span>{left}</span>
      <span className="tabular text-right whitespace-nowrap">{right}</span>
    </div>
  )
}

const Dashes = () => <div className="my-1.5 border-t border-dashed border-black" />

function Slip({ sale, settings, narrow }: { sale: Sale; settings: Settings; narrow: boolean }) {
  const { shop } = settings
  return (
    <div className="bg-white text-black" style={{ width: narrow ? '48mm' : '72mm', fontSize: narrow ? '10.5px' : '12px', lineHeight: 1.4 }}>
      <div className="text-center">
        <p className="font-bold" style={{ fontSize: '1.4em', lineHeight: 1.25 }}>
          {shop.name}
        </p>
        {shop.branch && <p>สาขา {shop.branch}</p>}
        {shop.address && <p className="whitespace-pre-line">{shop.address}</p>}
        {shop.phone && <p>โทร {shop.phone}</p>}
        {shop.taxId && <p>เลขผู้เสียภาษี {shop.taxId}</p>}
      </div>
      <Dashes />
      <p className="text-center font-bold">ใบเสร็จรับเงิน{sale.status === 'void' && ' (ยกเลิกแล้ว)'}</p>
      <Row left={`เลขที่ ${sale.billNo}`} right="" />
      <p>{thaiDateTime(sale.createdAt)}</p>
      {settings.receipt.showCashier && sale.cashier && <p>พนักงาน {sale.cashier}</p>}
      <Dashes />
      {sale.items.map((item) => (
        <div key={item.id} style={{ marginBottom: '0.3em' }}>
          <p>{item.name}</p>
          <Row left={<span className="tabular">&nbsp;&nbsp;{item.qty} × {baht(item.price)}</span>} right={baht(item.total)} />
        </div>
      ))}
      <Dashes />
      <Row left={`รวม ${sale.itemCount} ชิ้น`} right={baht(sale.subtotal)} />
      {sale.discount > 0 && <Row left="ส่วนลด" right={`-${baht(sale.discount)}`} />}
      <Row left={<b>ยอดสุทธิ</b>} right={<b style={{ fontSize: '1.35em' }}>{baht(sale.total)}</b>} />
      <Dashes />
      {sale.cashAmount > 0 && <Row left="รับเงินสด" right={baht(sale.received)} />}
      {sale.transferAmount > 0 && <Row left="โอน/พร้อมเพย์" right={baht(sale.transferAmount)} />}
      {sale.cashAmount > 0 && <Row left="เงินทอน" right={baht(sale.changeDue)} />}
      {sale.status === 'void' && <p className="mt-1 font-bold">ยกเลิก: {sale.voidReason}</p>}
      {shop.footer && (
        <>
          <Dashes />
          <p className="text-center">{shop.footer}</p>
        </>
      )}
    </div>
  )
}

function PaperReceipt({ sale, settings, a4 }: { sale: Sale; settings: Settings; a4: boolean }) {
  const { shop } = settings
  const cell = 'border border-slate-400 px-2 py-1'
  return (
    <div className="relative bg-white text-slate-900" style={{ width: a4 ? '186mm' : '130mm', fontSize: a4 ? '12px' : '10px', lineHeight: 1.45 }}>
      {sale.status === 'void' && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <span className="-rotate-20 rounded-xl border-8 border-rose-500/40 px-8 text-[6em] font-black text-rose-500/30">ยกเลิก</span>
        </div>
      )}
      <header className="flex items-start justify-between gap-4 border-b-2 border-slate-800 pb-3">
        <div className="min-w-0">
          <h1 className="font-bold" style={{ fontSize: '1.9em', lineHeight: 1.2 }}>
            {shop.name}
          </h1>
          {shop.branch && <p>สาขา {shop.branch}</p>}
          {shop.address && <p className="whitespace-pre-line">{shop.address}</p>}
          {shop.phone && <p>โทร {shop.phone}</p>}
          {shop.taxId && <p>เลขประจำตัวผู้เสียภาษี {shop.taxId}</p>}
        </div>
        <div className="shrink-0 text-right">
          <p className="font-bold" style={{ fontSize: '1.7em' }}>
            ใบเสร็จรับเงิน
          </p>
          <p className="tracking-widest text-slate-500">RECEIPT</p>
          <p className="mt-2">
            เลขที่ <b className="tabular">{sale.billNo}</b>
          </p>
          <p>วันที่ {thaiDateTime(sale.createdAt)}</p>
          {settings.receipt.showCashier && sale.cashier && <p>พนักงาน {sale.cashier}</p>}
        </div>
      </header>

      <table className="mt-4 w-full border-collapse">
        <thead>
          <tr className="bg-slate-100">
            <th className={cell + ' w-[7%]'}>ลำดับ</th>
            <th className={cell + ' text-left'}>รายการ</th>
            <th className={cell + ' w-[12%]'}>จำนวน</th>
            <th className={cell + ' w-[16%] text-right'}>ราคา/หน่วย</th>
            <th className={cell + ' w-[18%] text-right'}>จำนวนเงิน</th>
          </tr>
        </thead>
        <tbody>
          {sale.items.map((item, i) => (
            <tr key={item.id}>
              <td className={cell + ' text-center'}>{i + 1}</td>
              <td className={cell}>
                {item.name}
                {item.code && <span className="ml-1 text-slate-500">({item.code})</span>}
              </td>
              <td className={cell + ' text-center tabular'}>
                {item.qty} {item.unit}
              </td>
              <td className={cell + ' text-right tabular'}>{baht(item.price)}</td>
              <td className={cell + ' text-right tabular'}>{baht(item.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-3 flex justify-between gap-6">
        <div className="space-y-0.5">
          <p>
            ชำระโดย <b>{METHOD_LABEL[sale.method]}</b>
          </p>
          {sale.cashAmount > 0 && (
            <p className="tabular">
              รับเงินสด {baht(sale.received)} · ทอน {baht(sale.changeDue)}
            </p>
          )}
          {sale.transferAmount > 0 && <p className="tabular">โอน {baht(sale.transferAmount)}</p>}
          {sale.status === 'void' && <p className="font-bold text-rose-700">ยกเลิกบิล: {sale.voidReason}</p>}
        </div>
        <table className="shrink-0 border-collapse" style={{ minWidth: '45%' }}>
          <tbody>
            <tr>
              <td className="px-2 py-0.5">รวมเป็นเงิน</td>
              <td className="px-2 py-0.5 text-right tabular">{baht(sale.subtotal)}</td>
            </tr>
            {sale.discount > 0 && (
              <tr>
                <td className="px-2 py-0.5">ส่วนลด</td>
                <td className="px-2 py-0.5 text-right tabular">-{baht(sale.discount)}</td>
              </tr>
            )}
            <tr className="bg-slate-100 font-bold" style={{ fontSize: '1.2em' }}>
              <td className="px-2 py-1">ยอดสุทธิ</td>
              <td className="px-2 py-1 text-right tabular">{baht(sale.total)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-right">({thaiBahtText(sale.total)})</p>

      <div className="mt-12 grid grid-cols-2 gap-16 text-center">
        <div className="border-t border-dotted border-slate-500 pt-1">ผู้รับเงิน</div>
        <div className="border-t border-dotted border-slate-500 pt-1">วันที่</div>
      </div>
      {shop.footer && <p className="mt-6 text-center text-slate-500">{shop.footer}</p>}
    </div>
  )
}
