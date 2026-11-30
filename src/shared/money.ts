// Money is kept as integer satang everywhere so 0.1 + 0.2 problems never reach a bill.

/** "1,250.50" or 1250.5 -> 125050 satang. Returns NaN for text that is not a number. */
export function toSatang(input: string | number): number {
  const value = typeof input === 'number' ? input : Number(input.replace(/[,\s฿]/g, ''))
  if (!Number.isFinite(value)) return NaN
  return Math.round(value * 100)
}

/** 125050 -> "1,250.50" */
export function baht(satang: number): string {
  return (satang / 100).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/** 125050 -> "1250.5" (for input fields) */
export function bahtInput(satang: number): string {
  return String(satang / 100)
}

// ------------------------------------------------------------------ amount in Thai words (บาทถ้วน)

const DIGITS = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า']
const PLACES = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน']

function readThai(n: number, afterHigherPart = false): string {
  if (n >= 1_000_000) return readThai(Math.floor(n / 1_000_000)) + 'ล้าน' + readThai(n % 1_000_000, true)
  const digits = String(n)
  let text = ''
  for (let i = 0; i < digits.length; i++) {
    const d = Number(digits[i])
    const place = digits.length - i - 1
    if (d === 0) continue
    if (place === 1 && d === 1) text += 'สิบ'
    else if (place === 1 && d === 2) text += 'ยี่สิบ'
    else if (place === 0 && d === 1 && (digits.length > 1 || afterHigherPart)) text += 'เอ็ด'
    else text += DIGITS[d] + PLACES[place]
  }
  return text
}

/** 125050 -> "หนึ่งพันสองร้อยห้าสิบบาทห้าสิบสตางค์" (as on Thai receipts and cheques) */
export function thaiBahtText(satang: number): string {
  const bahtPart = Math.floor(satang / 100)
  const stang = satang % 100
  if (bahtPart === 0 && stang === 0) return 'ศูนย์บาทถ้วน'
  return (bahtPart > 0 ? readThai(bahtPart) + 'บาท' : '') + (stang === 0 ? 'ถ้วน' : readThai(stang) + 'สตางค์')
}
