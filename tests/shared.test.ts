import { describe, expect, test } from 'bun:test'
import { settlePayment } from '../src/shared/payment'
import { promptPayPayload, isValidPromptPayId } from '../src/shared/promptpay'
import { baht, thaiBahtText, toSatang } from '../src/shared/money'
import { localDate } from '../src/shared/dates'

describe('money', () => {
  test('satang conversion has no floating point surprises', () => {
    expect(toSatang('19.99')).toBe(1999)
    expect(toSatang('1,250.5')).toBe(125050)
    expect(toSatang(0.1 + 0.2)).toBe(30)
    expect(Number.isNaN(toSatang('abc'))).toBe(true)
    expect(baht(125050)).toBe('1,250.50')
  })
  test('amount in Thai words', () => {
    expect(thaiBahtText(100)).toBe('หนึ่งบาทถ้วน')
    expect(thaiBahtText(1100)).toBe('สิบเอ็ดบาทถ้วน')
    expect(thaiBahtText(2100)).toBe('ยี่สิบเอ็ดบาทถ้วน')
    expect(thaiBahtText(10100)).toBe('หนึ่งร้อยเอ็ดบาทถ้วน')
    expect(thaiBahtText(125050)).toBe('หนึ่งพันสองร้อยห้าสิบบาทห้าสิบสตางค์')
    expect(thaiBahtText(100000100)).toBe('หนึ่งล้านเอ็ดบาทถ้วน')
    expect(thaiBahtText(2500000000)).toBe('ยี่สิบห้าล้านบาทถ้วน')
    expect(thaiBahtText(25)).toBe('ยี่สิบห้าสตางค์')
    expect(thaiBahtText(0)).toBe('ศูนย์บาทถ้วน')
  })
})

describe('payment', () => {
  test('cash, transfer and mixed', () => {
    expect(settlePayment(5000, { method: 'cash', received: 10000, transferAmount: 0 })).toEqual({ ok: true, cashAmount: 5000, transferAmount: 0, received: 10000, changeDue: 5000 })
    expect(settlePayment(5000, { method: 'cash', received: 4000, transferAmount: 0 }).ok).toBe(false)
    expect(settlePayment(5000, { method: 'transfer', received: 0, transferAmount: 0 })).toMatchObject({ ok: true, transferAmount: 5000, changeDue: 0 })
    expect(settlePayment(5000, { method: 'mixed', received: 2500, transferAmount: 3000 })).toMatchObject({ ok: true, cashAmount: 2000, changeDue: 500 })
    expect(settlePayment(5000, { method: 'mixed', received: 0, transferAmount: 5000 }).ok).toBe(false)
  })
})

describe('PromptPay QR', () => {
  // expected values generated with the promptpay-qr reference library
  test('matches the reference payloads', () => {
    expect(promptPayPayload('0801234567')).toBe('00020101021129370016A000000677010111011300668012345675802TH530376463046197')
    expect(promptPayPayload('0801234567', 422)).toBe('00020101021229370016A000000677010111011300668012345675802TH530376454044.22630444FE')
    expect(promptPayPayload('1111111111111')).toBe('00020101021129370016A000000677010111021311111111111115802TH530376463047B5A')
    expect(promptPayPayload('089-999-9999', 12999)).toBe('00020101021229370016A000000677010111011300668999999995802TH53037645406129.996304B479')
    expect(promptPayPayload('004999000288505', 100)).toBe('00020101021229390016A00000067701011103150049990002885055802TH530376454041.006304B540')
  })
  test('accepts phone, ID and e-wallet numbers only', () => {
    expect(isValidPromptPayId('081-234-5678')).toBe(true)
    expect(isValidPromptPayId('1234567890123')).toBe(true)
    expect(isValidPromptPayId('12345')).toBe(false)
  })
})

describe('dates', () => {
  test('local date uses the shop time zone', () => {
    // 2026-11-29 18:30 UTC is already 30 Nov in Bangkok
    expect(localDate(new Date('2026-11-29T18:30:00Z'))).toBe('2026-11-30')
  })
})
