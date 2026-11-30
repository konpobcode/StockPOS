// Little browser helpers: beeps for the scanner and shrinking product photos before upload.

let audio: AudioContext | null = null

/** Short beep like a supermarket scanner; a low buzz for "not found". */
export function beep(kind: 'ok' | 'error' = 'ok') {
  try {
    audio ??= new AudioContext()
    const now = audio.currentTime
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.type = kind === 'ok' ? 'sine' : 'square'
    osc.frequency.value = kind === 'ok' ? 1400 : 180
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(kind === 'ok' ? 0.18 : 0.08, now + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (kind === 'ok' ? 0.1 : 0.3))
    osc.connect(gain).connect(audio.destination)
    osc.start(now)
    osc.stop(now + 0.35)
  } catch {
    // no sound available: fine
  }
}

/** Makes a photo at most `maxSize` px wide/high and re-encodes it (WebP, or JPEG on old browsers). */
export async function shrinkImage(file: File, maxSize = 800): Promise<File> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff' // transparent PNGs get a white background
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const encode = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85))
  let blob = await encode('image/webp')
  if (!blob || blob.type !== 'image/webp') blob = await encode('image/jpeg')
  if (!blob) throw new Error('แปลงรูปไม่สำเร็จ')
  return new File([blob], blob.type === 'image/webp' ? 'product.webp' : 'product.jpg', { type: blob.type })
}
