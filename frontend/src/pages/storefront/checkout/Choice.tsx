import type { ReactNode } from 'react'

/** One option of a checkout question. The whole row is the target. */
export function Choice({ name, value, checked, onChange, title, note, end, disabled = false }: {
  name: string
  value: string
  checked: boolean
  onChange: () => void
  title: string
  note?: ReactNode
  end?: ReactNode
  disabled?: boolean
}) {
  return (
    <label
      className={`flex min-h-14 items-center gap-3 rounded-control border bg-surface px-4 py-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring ${
        checked ? 'border-brand-ink ring-1 ring-brand-ink' : 'border-border'
      } ${disabled ? 'cursor-not-allowed text-text-secondary' : 'cursor-pointer hover:bg-subtle'}`}
    >
      <input type="radio" name={name} value={value} checked={checked} disabled={disabled} onChange={onChange} className="h-4 w-4 shrink-0 accent-brand-ink outline-none" />
      <span className="min-w-0 flex-1 break-words">
        <span className="block text-sm font-semibold">{title}</span>
        {note && <span className="block text-sm text-text-secondary">{note}</span>}
      </span>
      {end && <span className="shrink-0 text-sm font-semibold tabular-nums">{end}</span>}
    </label>
  )
}
