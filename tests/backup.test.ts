import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import type { Db } from '../src/server/db/database'
import { BackupError, decryptBackup, encryptBackup } from '../src/server/lib/backup-crypto'
import { createBackupFile, readBackupFile, restoreSnapshot, snapshotCounts } from '../src/server/services/backup'
import { createProduct, getProductImage, listProducts, setProductImage } from '../src/server/services/products'
import { createSale } from '../src/server/services/sales'
import { closeDb, freshDb } from './helpers'

const PASSWORD = 'ร้านเรา-2569!'

async function reason(promise: Promise<unknown>) {
  const err = await promise.then(
    () => null,
    (e) => e,
  )
  expect(err).toBeInstanceOf(BackupError)
  return (err as BackupError).reason
}

describe('backup encryption', () => {
  test('round trip; wrong password; edited file; not a backup', async () => {
    const plain = new TextEncoder().encode('ยอดขายวันนี้ 12,345 บาท')
    const file = await encryptBackup(plain, PASSWORD)
    expect(new TextDecoder().decode(await decryptBackup(file, PASSWORD))).toBe('ยอดขายวันนี้ 12,345 บาท')
    expect(await reason(decryptBackup(file, 'รหัสผิด'))).toBe('wrong-password')

    const edited = new Uint8Array(file)
    edited[edited.length - 20] ^= 1
    expect(await reason(decryptBackup(edited, PASSWORD))).toBe('damaged')

    const editedHeader = new Uint8Array(file)
    editedHeader[20] ^= 1 // inside the salt
    expect(['wrong-password', 'damaged']).toContain(await reason(decryptBackup(editedHeader, PASSWORD)))

    expect(await reason(decryptBackup(new TextEncoder().encode('{"app":"stock-pos"}'), PASSWORD))).toBe('not-backup')
  })

  test('two backups of the same data never look the same', async () => {
    const plain = new TextEncoder().encode('same')
    const a = await encryptBackup(plain, PASSWORD)
    const b = await encryptBackup(plain, PASSWORD)
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(false)
  })
})

describe('backup and restore', () => {
  let source: Db
  let target: Db
  beforeEach(async () => {
    source = await freshDb()
  })
  afterEach(async () => {
    await closeDb(source)
    if (target && target !== source) await closeDb(target)
  })

  test('the file hides the data and restores everything, pictures included', async () => {
    const product = await createProduct(source, { name: 'ข้าวหอมมะลิ 5 กก.', code: 'RICE5', price: 18500, cost: 15000, initialStock: 20 }, 'owner')
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 8, 7, 6, 5])
    await setProductImage(source, product.id, jpeg)
    await createSale(source, { items: [{ productId: product.id, qty: 3 }], discount: 0, method: 'cash', received: 60000, transferAmount: 0 }, 'owner')

    const file = await createBackupFile(source, PASSWORD)
    const asText = Buffer.from(file).toString('latin1')
    expect(asText.startsWith('STKPOS-BACKUP')).toBe(true)
    expect(asText.includes('RICE5')).toBe(false)
    expect(Buffer.from(file).includes(Buffer.from('ข้าวหอมมะลิ'))).toBe(false)

    expect(await reason(readBackupFile(file, 'not-the-password'))).toBe('wrong-password')
    const snapshot = await readBackupFile(file, PASSWORD)
    expect(snapshotCounts(snapshot)).toEqual({ products: 1, sales: 1, movements: 2 })

    // restore into the same database after a mistake, and into a brand-new one
    await createProduct(source, { name: 'สินค้าที่เพิ่มทีหลัง', price: 100 }, 'owner')
    await restoreSnapshot(source, snapshot)
    expect((await listProducts(source)).map((p) => p.name)).toEqual(['ข้าวหอมมะลิ 5 กก.'])

    target = await freshDb()
    await restoreSnapshot(target, snapshot)
    const [restored] = await listProducts(target)
    expect(restored).toMatchObject({ code: 'RICE5', stock: 17, cost: 15000, imageVersion: 1 })
    expect([...(await getProductImage(target, restored.id))!.bytes]).toEqual([...jpeg])
  })
})
