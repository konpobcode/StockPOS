import type { Db } from '../db/database'
import type { Settings } from '../../shared/types'

export const DEFAULT_SETTINGS: Settings = {
  shop: { name: 'ร้านของฉัน', branch: '', address: '', phone: '', taxId: '', footer: 'ขอบคุณที่อุดหนุน' },
  receipt: { size: '80mm', showCashier: true },
  payment: { promptpay: '' },
  pos: { allowNegativeStock: false, staffDiscount: false },
}

export type SettingsSection = keyof Settings

export async function getSettings(db: Db): Promise<Settings> {
  const settings = structuredClone(DEFAULT_SETTINGS)
  const rows = await db.sql`SELECT key, value FROM settings`
  for (const row of rows) {
    const section = row.key as SettingsSection
    if (!(section in settings)) continue
    try {
      const saved = JSON.parse(row.value) as Record<string, unknown>
      const target = settings[section] as Record<string, unknown>
      // copy only known fields with the right type
      for (const field of Object.keys(target)) {
        if (typeof saved[field] === typeof target[field]) target[field] = saved[field]
      }
    } catch {
      // a broken row falls back to the defaults
    }
  }
  return settings
}

export async function saveSettings<K extends SettingsSection>(db: Db, section: K, value: Settings[K]): Promise<Settings> {
  await db.sql`
    INSERT INTO settings (key, value) VALUES (${section}, ${JSON.stringify(value)})
    ON CONFLICT (key) DO UPDATE SET value = excluded.value`
  return getSettings(db)
}
