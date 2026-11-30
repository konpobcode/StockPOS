// Dates are stored as ISO strings (UTC). Daily totals use the shop's local date.

export const SHOP_TIME_ZONE = 'Asia/Bangkok'

/** Date -> "2026-11-29" in the shop's time zone */
export function localDate(date: Date = new Date(), timeZone = SHOP_TIME_ZONE): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

/** 0-23 in the shop's time zone */
export function localHour(date: Date, timeZone = SHOP_TIME_ZONE): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(date))
}

/** "29 พ.ย. 2569 14:05" */
export function thaiDateTime(iso: string, timeZone = SHOP_TIME_ZONE): string {
  return new Intl.DateTimeFormat('th-TH', { timeZone, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))
}

/** "2026-11-29" -> "29 พฤศจิกายน 2569" */
export function thaiDate(day: string, style: 'long' | 'medium' = 'long'): string {
  return new Intl.DateTimeFormat('th-TH', { timeZone: 'UTC', dateStyle: style }).format(new Date(day + 'T00:00:00Z'))
}

/** "2026-11" -> "พฤศจิกายน 2569" */
export function thaiMonth(month: string): string {
  return new Intl.DateTimeFormat('th-TH', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(month + '-01T00:00:00Z'))
}

/** "2026" -> "พ.ศ. 2569" */
export function thaiYear(year: string): string {
  return 'พ.ศ. ' + (Number(year) + 543)
}

/** number of days in a "YYYY-MM" month */
export function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}
