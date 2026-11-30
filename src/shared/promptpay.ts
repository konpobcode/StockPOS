// PromptPay QR payload (EMVCo merchant-presented QR, Thai PromptPay variant).
// Any Thai banking app can scan it; with an amount the customer does not need to type the price.

const PROMPTPAY_AID = 'A000000677010111'

function field(id: string, value: string): string {
  return id + String(value.length).padStart(2, '0') + value
}

/** CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF), required by the EMVCo spec */
function crc16(text: string): string {
  let crc = 0xffff
  for (let i = 0; i < text.length; i++) {
    crc ^= text.charCodeAt(i) << 8
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

/** true for a mobile number (10 digits), national/tax ID (13) or e-wallet ID (15) */
export function isValidPromptPayId(id: string): boolean {
  const digits = id.replace(/\D/g, '')
  return /^0\d{9}$/.test(digits) || digits.length === 13 || digits.length === 15
}

/**
 * @param id mobile number, national ID / tax ID, or e-wallet ID
 * @param amountSatang amount to pay; omit for a QR where the customer types the amount
 */
export function promptPayPayload(id: string, amountSatang?: number): string {
  const digits = id.replace(/\D/g, '')
  let account: string
  if (digits.length >= 15) account = field('03', digits)
  else if (digits.length >= 13) account = field('02', digits)
  else account = field('01', ('0000000000000' + digits.replace(/^0/, '66')).slice(-13))

  let payload =
    field('00', '01') +
    field('01', amountSatang ? '12' : '11') +
    field('29', field('00', PROMPTPAY_AID) + account) +
    field('58', 'TH') +
    field('53', '764')
  if (amountSatang) payload += field('54', (amountSatang / 100).toFixed(2))
  payload += '6304'
  return payload + crc16(payload)
}
