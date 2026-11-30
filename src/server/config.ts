import { mkdirSync } from 'node:fs'
import path from 'node:path'

/** true when running as the single-file program made by `bun run build` */
export const IS_COMPILED = !path.basename(process.execPath).toLowerCase().startsWith('bun')
export const IS_PROD = IS_COMPILED || process.env.NODE_ENV === 'production'

const baseDir = IS_COMPILED ? path.dirname(process.execPath) : process.cwd()

/** `--data=D:\shop2` on the command line, e.g. to run a second shop or a test copy */
const dataArgument = process.argv.find((arg) => arg.startsWith('--data='))?.slice('--data='.length)

/** Everything the shop owns lives here: the offline database, login data and automatic backups. */
export const DATA_DIR = path.resolve(dataArgument || process.env.DATA_DIR || path.join(baseDir, 'data'))
export const BACKUP_DIR = path.join(DATA_DIR, 'backups')
/** short fingerprint of the data folder: the reset tool only stops the copy that uses this folder */
export const DATA_ID = new Bun.CryptoHasher('sha256').update(DATA_DIR.toLowerCase()).digest('hex').slice(0, 16)
/** written while the program runs ({ pid, port }) so the reset tool can find it */
export const SERVER_INFO_FILE = path.join(DATA_DIR, 'server.json')
/** login accounts, sessions and which database to use (always on this computer) */
export const SYSTEM_DB_FILE = path.join(DATA_DIR, 'system.db')
/** products, stock and sales when the shop uses offline mode */
export const LOCAL_DB_FILE = path.join(DATA_DIR, 'stock.db')

export const PORT = Number(process.env.PORT ?? 3000)
/** 127.0.0.1 = only this computer can open the shop. HOST=0.0.0.0 lets tablets on the same Wi-Fi connect. */
export const HOST = process.env.HOST ?? '127.0.0.1'

export function ensureDataDirs() {
  mkdirSync(BACKUP_DIR, { recursive: true })
}
