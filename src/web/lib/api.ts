import { treaty } from '@elysia/eden'
// type-only import: the browser bundle gets the route types, not the server code
import type { App } from '../../server/app'

/** Fully typed client for the Elysia API (Eden Treaty) */
export const api = treaty<App>(location.origin).api

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

type EdenResult<T> = { data: T; error: null } | { data: null; error: { status: unknown; value: unknown } }

/** Returns the data of an API call, or throws ApiError with the Thai message from the server. */
export async function call<T>(request: Promise<EdenResult<T>>): Promise<T> {
  let result: EdenResult<T>
  try {
    result = await request
  } catch {
    throw new ApiError(0, 'เชื่อมต่อโปรแกรมไม่ได้ ตรวจสอบว่าโปรแกรมยังเปิดอยู่')
  }
  if (result.error) {
    const status = Number(result.error.status)
    const value = result.error.value as { message?: unknown } | null
    if (status === 401) window.dispatchEvent(new Event('auth:expired'))
    throw new ApiError(status, typeof value?.message === 'string' ? value.message : 'เกิดข้อผิดพลาด ลองใหม่อีกครั้ง')
  }
  return result.data as T
}

/** POSTs JSON and saves the file the server sends back (encrypted backups). */
export async function downloadFile(url: string, body: unknown, fallbackName: string): Promise<string> {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { message?: string }
    throw new ApiError(res.status, data.message ?? 'ดาวน์โหลดไม่สำเร็จ')
  }
  const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? fallbackName
  saveBlob(await res.blob(), name)
  return name
}

export function saveBlob(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}

export const productImageUrl = (id: string, version: number) => `/api/products/${id}/image?v=${version}`

export const errorMessage = (err: unknown) => (err instanceof Error ? err.message : 'เกิดข้อผิดพลาด')
