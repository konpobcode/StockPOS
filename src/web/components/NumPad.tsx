import { Delete } from 'lucide-react'

/** On-screen number pad for touch screens. Works on a text value like "1250.5". */
export function NumPad({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const press = (key: string) => {
    if (key === 'back') return onChange(value.slice(0, -1))
    if (key === 'clear') return onChange('')
    if (key === '.' && value.includes('.')) return
    if (value.includes('.') && value.split('.')[1].length >= 2) return
    if (value.replace('.', '').length >= 9) return
    onChange(value === '0' && key !== '.' ? key : value + key)
  }
  const keys = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '00', '0', '.']
  return (
    <div className="grid grid-cols-4 gap-2">
      <div className="col-span-3 grid grid-cols-3 gap-2">
        {keys.map((key) => (
          <button key={key} type="button" onClick={() => press(key)} className="h-12 rounded-xl bg-slate-100 text-xl font-semibold text-slate-800 tabular hover:bg-slate-200 active:bg-slate-300">
            {key}
          </button>
        ))}
      </div>
      <div className="grid gap-2">
        <button type="button" onClick={() => press('back')} className="grid h-full place-items-center rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200" aria-label="ลบ">
          <Delete className="size-6" />
        </button>
        <button type="button" onClick={() => press('clear')} className="h-full rounded-xl bg-slate-100 text-sm font-semibold text-slate-600 hover:bg-slate-200">
          ล้าง
        </button>
      </div>
    </div>
  )
}
