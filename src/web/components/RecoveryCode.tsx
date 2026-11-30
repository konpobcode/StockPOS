import { Copy, Download, KeyRound } from 'lucide-react'
import { saveBlob } from '../lib/api'
import { thaiDateTime } from '../../shared/dates'
import { useToast } from './Toast'
import { Button } from './ui'

/** Shows a one-time recovery code with copy / save buttons */
export function RecoveryCodeBox({ code, username }: { code: string; username: string }) {
  const toast = useToast()
  const save = () => {
    const text = [
      'Stock POS - รหัสกู้คืนบัญชี',
      '',
      `ชื่อผู้ใช้: ${username}`,
      `รหัสกู้คืน: ${code}`,
      `สร้างเมื่อ: ${thaiDateTime(new Date().toISOString())}`,
      '',
      'ใช้เมื่อลืมรหัสผ่าน: หน้าเข้าสู่ระบบ > ลืมรหัสผ่าน',
      'ใช้ได้ครั้งเดียว หลังใช้แล้วระบบจะให้รหัสกู้คืนใหม่',
      'เก็บไว้ในที่ปลอดภัย ใครมีรหัสนี้สามารถตั้งรหัสผ่านใหม่ให้บัญชีนี้ได้',
      '',
    ].join('\r\n')
    saveBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), `stock-pos-recovery-${username}.txt`)
  }
  return (
    <div className="space-y-3">
      <div className="rounded-2xl border-2 border-dashed border-amber-400 bg-amber-50 p-4 text-center">
        <p className="flex items-center justify-center gap-1.5 text-sm font-medium text-amber-900">
          <KeyRound className="size-4" /> รหัสกู้คืนของ {username}
        </p>
        <p className="mt-2 font-mono text-2xl font-bold tracking-widest text-slate-900 select-all">{code}</p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <Button
          variant="outline"
          size="sm"
          icon={<Copy className="size-4" />}
          onClick={() => navigator.clipboard.writeText(code).then(() => toast.success('คัดลอกแล้ว'), () => toast.error('คัดลอกไม่ได้'))}
        >
          คัดลอก
        </Button>
        <Button variant="outline" size="sm" icon={<Download className="size-4" />} onClick={save}>
          บันทึกเป็นไฟล์
        </Button>
      </div>
      <ul className="list-disc space-y-0.5 pl-5 text-sm text-slate-600">
        <li>ใช้ตอนลืมรหัสผ่าน ที่หน้าเข้าสู่ระบบ &gt; ลืมรหัสผ่าน</li>
        <li>แสดงครั้งเดียว จดหรือบันทึกเก็บไว้นอกเครื่อง (ใช้ได้ครั้งเดียว ใช้แล้วจะได้รหัสใหม่)</li>
        <li>ใครมีรหัสนี้ตั้งรหัสผ่านใหม่ได้ อย่าให้คนอื่นเห็น</li>
      </ul>
    </div>
  )
}
