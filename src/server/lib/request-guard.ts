// Checks that run before every API request.
import os from 'node:os'

const machineName = os.hostname().toLowerCase()
const extraHosts = (process.env.ALLOWED_HOSTS ?? '')
  .split(',')
  .map((h) => h.trim().toLowerCase())
  .filter(Boolean)

/**
 * The address the browser used to reach us. Allowed: localhost, IP addresses, this computer's
 * name, *.local and names listed in ALLOWED_HOSTS. Internet domain names are refused: that stops
 * "DNS rebinding", where a web page points its own domain at 127.0.0.1 to talk to this program.
 */
export function isAllowedHost(requestUrl: string): boolean {
  let hostname: string
  try {
    hostname = new URL(requestUrl).hostname.toLowerCase()
  } catch {
    return false
  }
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) return true
  if (hostname.startsWith('[') || /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) return true // IPv6 / IPv4
  if (hostname === machineName || hostname.endsWith('.local')) return true
  return extraHosts.includes(hostname)
}

/**
 * Write requests must come from our own pages. Browsers always send Origin on such requests
 * from another site; "null" (sandboxed frames, files) is refused too.
 */
export function isSameOrigin(origin: string | null, requestUrl: string): boolean {
  if (origin === null) return true // not sent by a browser page from another site
  try {
    return new URL(origin).host === new URL(requestUrl).host
  } catch {
    return false
  }
}
