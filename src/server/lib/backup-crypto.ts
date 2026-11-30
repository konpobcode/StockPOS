// Encrypted backup file format (.stkbak)
//
//   "STKPOS-BACKUP" | format | scrypt logN r p | salt(16) | iv(12) | password check(32) | ciphertext | GCM tag(16)
//
// - The password is never stored. scrypt (memory-hard, ~0.5 s) turns it into two keys.
// - Key 1 encrypts the data with AES-256-GCM. Key 2 makes the "password check" (an HMAC),
//   so a wrong password is reported clearly. Guessing passwords costs the same slow scrypt step.
// - GCM authenticates the header and the data: a file that was edited will not open.
import { createCipheriv, createDecipheriv, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

const MAGIC = Buffer.from('STKPOS-BACKUP', 'ascii')
const FORMAT = 1
const KDF = { logN: 17, r: 8, p: 1 } // 128 MiB of memory per guess
const HEADER_LENGTH = MAGIC.length + 4 + 16 + 12 + 32
const TAG_LENGTH = 16
const MAX_KDF_MEMORY = 256 * 1024 * 1024

export type BackupErrorReason = 'not-backup' | 'unsupported' | 'wrong-password' | 'damaged'

export class BackupError extends Error {
  constructor(
    readonly reason: BackupErrorReason,
    message: string,
  ) {
    super(message)
  }
}

function deriveKeys(password: string, salt: Buffer, logN: number, r: number, p: number) {
  return new Promise<{ encryptionKey: Buffer; checkKey: Buffer }>((resolve, reject) => {
    scrypt(password.normalize('NFC'), salt, 64, { N: 2 ** logN, r, p, maxmem: MAX_KDF_MEMORY + 16 * 1024 * 1024 }, (err, key) => {
      if (err) reject(err)
      else resolve({ encryptionKey: key.subarray(0, 32), checkKey: key.subarray(32) })
    })
  })
}

const passwordCheck = (checkKey: Buffer) => createHmac('sha256', checkKey).update('stock-pos backup password check').digest()

export async function encryptBackup(plain: Uint8Array, password: string): Promise<Uint8Array> {
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const { encryptionKey, checkKey } = await deriveKeys(password, salt, KDF.logN, KDF.r, KDF.p)
  const header = Buffer.concat([MAGIC, Buffer.from([FORMAT, KDF.logN, KDF.r, KDF.p]), salt, iv, passwordCheck(checkKey)])
  const cipher = createCipheriv('aes-256-gcm', encryptionKey, iv)
  cipher.setAAD(header)
  const body = Buffer.concat([cipher.update(plain), cipher.final()])
  return Buffer.concat([header, body, cipher.getAuthTag()])
}

export function looksLikeBackup(file: Uint8Array): boolean {
  return file.length >= HEADER_LENGTH + TAG_LENGTH && Buffer.from(file.subarray(0, MAGIC.length)).equals(MAGIC)
}

export async function decryptBackup(file: Uint8Array, password: string): Promise<Uint8Array> {
  if (!looksLikeBackup(file)) throw new BackupError('not-backup', 'ไฟล์นี้ไม่ใช่ไฟล์สำรองข้อมูลของโปรแกรมนี้')
  const buf = Buffer.from(file.buffer, file.byteOffset, file.byteLength)
  let offset = MAGIC.length
  const [format, logN, r, p] = buf.subarray(offset, (offset += 4))
  if (format !== FORMAT) throw new BackupError('unsupported', 'ไฟล์สำรองนี้มาจากโปรแกรมเวอร์ชันใหม่กว่า กรุณาอัปเดตโปรแกรมก่อน')
  if (logN < 14 || logN > 20 || r < 1 || r > 16 || p < 1 || p > 4 || 128 * 2 ** logN * r > MAX_KDF_MEMORY) {
    throw new BackupError('damaged', 'ไฟล์สำรองเสียหาย')
  }
  const salt = buf.subarray(offset, (offset += 16))
  const iv = buf.subarray(offset, (offset += 12))
  const check = buf.subarray(offset, (offset += 32))

  const { encryptionKey, checkKey } = await deriveKeys(password, salt, logN, r, p)
  if (!timingSafeEqual(passwordCheck(checkKey), check)) {
    throw new BackupError('wrong-password', 'รหัสผ่านของไฟล์สำรองไม่ถูกต้อง')
  }
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey, iv)
  decipher.setAAD(buf.subarray(0, HEADER_LENGTH))
  decipher.setAuthTag(buf.subarray(buf.length - TAG_LENGTH))
  try {
    return Buffer.concat([decipher.update(buf.subarray(HEADER_LENGTH, buf.length - TAG_LENGTH)), decipher.final()])
  } catch {
    throw new BackupError('damaged', 'ไฟล์สำรองถูกแก้ไขหรือเสียหาย จึงเปิดไม่ได้')
  }
}
