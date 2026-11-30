import { useEffect, useRef, useState } from 'react'
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser'
import { CameraOff, ScanLine } from 'lucide-react'
import { Modal } from './Modal'

/**
 * Camera scanner for barcodes and QR codes.
 * Calls onCode for every new code; the same code is ignored for 1.5 s so one scan adds one item.
 */
export function ScanModal({ open, onClose, onCode, title = 'สแกนบาร์โค้ด / QR ด้วยกล้อง', keepOpen = true }: { open: boolean; onClose: () => void; onCode: (code: string) => void; title?: string; keepOpen?: boolean }) {
  const video = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [last, setLast] = useState<string | null>(null)
  // keep the latest callbacks without restarting the camera on every render
  const onCodeRef = useRef(onCode)
  onCodeRef.current = onCode
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return
    setError(null)
    setLast(null)
    let controls: IScannerControls | null = null
    let stopped = false
    let lastCode = ''
    let lastAt = 0
    const reader = new BrowserMultiFormatReader()
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('เบราว์เซอร์นี้เปิดกล้องไม่ได้ (ต้องเปิดผ่าน http://localhost หรือ https)')
      return
    }
    reader
      .decodeFromConstraints({ video: { facingMode: { ideal: 'environment' } } }, video.current!, (result) => {
        if (!result) return
        const code = result.getText().trim()
        const now = Date.now()
        if (!code || (code === lastCode && now - lastAt < 1500)) return
        lastCode = code
        lastAt = now
        setLast(code)
        onCodeRef.current(code)
        if (!keepOpen) onCloseRef.current()
      })
      .then((c) => {
        if (stopped) c.stop()
        else controls = c
      })
      .catch(() => setError('เปิดกล้องไม่ได้ กรุณาอนุญาตให้ใช้กล้อง หรือใช้เครื่องยิงบาร์โค้ดแทน'))
    return () => {
      stopped = true
      controls?.stop()
    }
  }, [open, keepOpen])

  return (
    <Modal open={open} onClose={onClose} title={title} size="md">
      {error ? (
        <div className="flex flex-col items-center gap-3 py-10 text-center text-slate-600">
          <CameraOff className="size-10 text-slate-400" />
          <p>{error}</p>
        </div>
      ) : (
        <div className="relative overflow-hidden rounded-xl bg-black">
          <video ref={video} className="aspect-[4/3] w-full object-cover" muted playsInline />
          <div className="pointer-events-none absolute inset-x-10 top-1/2 h-0.5 -translate-y-1/2 animate-pulse bg-rose-500 shadow-[0_0_12px_2px_rgba(244,63,94,.7)]" />
        </div>
      )}
      <p className="mt-3 flex items-center gap-2 text-sm text-slate-500">
        <ScanLine className="size-4" />
        {last ? (
          <>
            สแกนล่าสุด: <span className="font-mono font-semibold text-slate-800">{last}</span>
          </>
        ) : (
          'หันบาร์โค้ดหรือ QR ให้อยู่ในกรอบ'
        )}
      </p>
    </Modal>
  )
}
