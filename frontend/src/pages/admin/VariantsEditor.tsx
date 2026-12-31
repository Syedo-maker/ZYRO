import { useId, useState } from 'react'
import { X } from 'lucide-react'
import { Button, rowActionStyles } from '../../components/ui/Button'
import { FIELD } from '../../components/ui/Input'
import {
  addOption,
  addValues,
  MAX_OPTIONS,
  removeOption,
  removeRow,
  removeValue,
  renameOption,
  restoreRows,
  setAll,
  setRow,
  setValue,
  variantsOf,
  type Matrix,
  type OptionDraft,
} from '../../lib/variants'

const CELL = `h-10 w-full min-w-0 border-border-input ${FIELD}`
// Written out in full: Tailwind reads the class names from the source.
const PLAIN = 'md:grid-cols-[minmax(6rem,1.2fr)_minmax(5rem,1fr)_minmax(5rem,1fr)_minmax(5rem,1.2fr)_4.5rem_2rem]'
const WITH_PICTURE = 'md:grid-cols-[6.5rem_minmax(6rem,1.2fr)_minmax(5rem,1fr)_minmax(5rem,1fr)_minmax(5rem,1.2fr)_4.5rem_2rem]'
const COMMON = ['Size', 'Colour', 'Material']

/** One value of an option. The word can be corrected without losing the stock kept under it. */
function Value({ words, option, onChange, onRemove }: { words: string; option: string; onChange: (words: string) => void; onRemove: () => void }) {
  const [typed, setTyped] = useState(words)
  const commit = () => (typed.trim() ? onChange(typed.trim()) : setTyped(words))
  return (
    <li className="flex items-center rounded-full border border-border-input bg-surface pl-3.5 pr-1">
      <input
        aria-label={`${option} ${words}`}
        value={typed}
        maxLength={40}
        size={Math.max(2, typed.length)}
        onChange={(e) => setTyped(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return
          e.preventDefault()
          commit()
        }}
        className="h-9 min-w-8 bg-transparent text-sm outline-none [field-sizing:content] focus:underline focus:underline-offset-4"
      />
      <button type="button" aria-label={`Remove ${words}`} onClick={onRemove} className="grid h-8 w-8 place-items-center rounded-full text-text-secondary hover:bg-subtle hover:text-text">
        <X aria-hidden="true" className="h-3.5 w-3.5" />
      </button>
    </li>
  )
}

function Option({ option, onChange, matrix }: { option: OptionDraft; matrix: Matrix; onChange: (m: Matrix) => void }) {
  const [typed, setTyped] = useState('')
  const id = useId()
  const name = option.name.trim() || 'this option'
  const add = () => {
    if (!typed.trim()) return
    onChange(addValues(matrix, option.id, typed))
    setTyped('')
  }
  return (
    <li className="grid gap-x-4 gap-y-3 border-b border-border py-4 first:pt-0 sm:grid-cols-[11rem_minmax(0,1fr)]">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-name`} className="text-sm font-medium">Option</label>
        <input id={`${id}-name`} list="option-names" maxLength={40} placeholder="Size" value={option.name} onChange={(e) => onChange(renameOption(matrix, option.id, e.target.value))} className={`h-11 border-border-input ${FIELD}`} />
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor={`${id}-value`} className="text-sm font-medium">Values</label>
          <button type="button" aria-label={`Remove ${name}`} onClick={() => onChange(removeOption(matrix, option.id))} className={`${rowActionStyles()} min-h-0!`}>Remove option</button>
        </div>
        <input
          id={`${id}-value`}
          value={typed}
          placeholder="Small, Medium, Large"
          enterKeyHint="done"
          onChange={(e) => setTyped(e.target.value)}
          onBlur={add}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            add()
          }}
          className={`h-11 border-border-input ${FIELD}`}
        />
        <ul role="list" aria-label={`Values of ${name}`} className="mt-1 flex flex-wrap gap-2 empty:hidden">
          {option.values.filter((v) => v.text).map((v) => (
            <Value key={v.id + v.text} words={v.text} option={name} onChange={(w) => onChange(setValue(matrix, option.id, v.id, w))} onRemove={() => onChange(removeValue(matrix, option.id, v.id))} />
          ))}
        </ul>
      </div>
    </li>
  )
}

/** One change for every row: a shirt is usually the same price in every size. */
function SetForAll({ onSet }: { onSet: (field: 'price' | 'cost' | 'stock', value: string) => void }) {
  const [field, setField] = useState<'price' | 'cost' | 'stock'>('price')
  const [value, setValueText] = useState('')
  const set = () => {
    if (value.trim()) onSet(field, value.trim())
    setValueText('')
  }
  return (
    <div role="group" aria-label="Set for all variants" className="flex flex-wrap gap-2">
      <select aria-label="What to set" value={field} onChange={(e) => setField(e.target.value as typeof field)} className={`h-10 border-border-input ${FIELD}`}>
        <option value="price">Every price</option>
        <option value="stock">Every stock</option>
        <option value="cost">Every cost</option>
      </select>
      <input
        aria-label="Set to"
        type="number"
        min="0"
        step={field === 'stock' ? 1 : 0.01}
        inputMode="decimal"
        value={value}
        onChange={(e) => setValueText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return
          e.preventDefault()
          set()
        }}
        className={`h-10 w-28 border-border-input ${FIELD}`}
      />
      <Button type="button" variant="secondary" className="h-10" disabled={!value.trim()} onClick={set}>Set all</Button>
    </div>
  )
}

/** The sizes, colours and so on a product is sold in, and one row for each combination. */
export function VariantsEditor({ matrix, images, elsewhere, onChange }: {
  matrix: Matrix
  images: string[]
  /** Units of a saved variant at the shop's other locations. */
  elsewhere: Record<string, number>
  onChange: (m: Matrix) => void
}) {
  const rows = variantsOf(matrix)
  const columns = images.length ? WITH_PICTURE : PLAIN
  const cell = (key: string, title: string, field: 'price' | 'cost' | 'sku' | 'stock', label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="flex min-w-0 flex-col gap-1 text-xs text-text-secondary">
      <span className="md:sr-only">{label}<span className="sr-only"> of {title}</span></span>
      <input value={(matrix.rows[key] ?? rows.find((r) => r.key === key)!.row)[field]} onChange={(e) => onChange(setRow(matrix, key, { [field]: e.target.value }))} className={CELL} {...props} />
    </label>
  )
  const number = { type: 'number', min: 0, step: '0.01', inputMode: 'decimal' } as const

  return (
    <div className="flex flex-col gap-4">
      <datalist id="option-names">{COMMON.map((n) => <option key={n} value={n} />)}</datalist>
      {matrix.options.length > 0 && (
        <ul role="list">
          {matrix.options.map((o) => <Option key={o.id} option={o} matrix={matrix} onChange={onChange} />)}
        </ul>
      )}
      {matrix.options.length < MAX_OPTIONS && (
        <Button type="button" variant="secondary" className="self-start" onClick={() => onChange(addOption(matrix, COMMON.find((n) => !matrix.options.some((o) => o.name.toLowerCase() === n.toLowerCase())) ?? ''))}>
          Add option
        </Button>
      )}

      {rows.length > 0 && (
        <section aria-label="Variants" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-semibold">{rows.length} {rows.length === 1 ? 'variant' : 'variants'}</h3>
            <SetForAll onSet={(field, value) => onChange(setAll(matrix, field, value))} />
          </div>
          <div aria-hidden="true" className={`hidden gap-2 text-xs font-medium text-text-secondary md:grid ${columns}`}>
            {images.length > 0 && <span>Picture</span>}
            <span>Variant</span><span>Price (MRP)</span><span>Cost</span><span>SKU</span><span>Stock</span>
          </div>
          <ul role="list" className="flex flex-col divide-y divide-border">
            {rows.map(({ key, title, row }) => (
              <li key={key} className={`grid grid-cols-2 items-center gap-2 py-3 md:py-2 ${columns}`}>
                {images.length > 0 && (
                  <div className="order-1 flex items-center gap-1.5 md:order-none">
                    <span className="h-10 w-10 shrink-0 overflow-hidden rounded-md bg-subtle">{images.includes(row.image) && <img src={row.image} alt="" className="h-full w-full object-cover" />}</span>
                    <select aria-label={`Picture of ${title}`} value={images.includes(row.image) ? row.image : ''} onChange={(e) => onChange(setRow(matrix, key, { image: e.target.value }))} className="h-10 min-w-0 flex-1 rounded-control border border-border-input bg-surface px-1 text-sm">
                      <option value="">None</option>
                      {images.map((src, i) => <option key={src} value={src}>{i + 1}</option>)}
                    </select>
                  </div>
                )}
                <span className="col-span-2 min-w-0 break-words text-sm font-medium md:col-span-1">
                  {title}
                  {row.id && elsewhere[row.id] > 0 && <span className="block text-xs font-normal text-text-secondary">{elsewhere[row.id]} at other locations</span>}
                </span>
                <div className="contents [&>label]:order-1 md:[&>label]:order-none">
                  {cell(key, title, 'price', 'Price (MRP)', { ...number, required: true })}
                  {cell(key, title, 'cost', 'Cost', number)}
                  {cell(key, title, 'sku', 'SKU', { maxLength: 100 })}
                  {cell(key, title, 'stock', 'Stock', { type: 'number', min: 0, step: 1, inputMode: 'numeric', required: true })}
                </div>
                <button type="button" aria-label={`Remove ${title}`} onClick={() => onChange(removeRow(matrix, key))} className="order-1 grid h-10 w-10 place-items-center self-end justify-self-end rounded-full text-text-secondary hover:bg-subtle hover:text-danger md:order-none md:w-8">
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {matrix.removed.length > 0 && matrix.options.length > 0 && (
        <button type="button" className={`${rowActionStyles()} self-start`} onClick={() => onChange(restoreRows(matrix))}>Add every combination</button>
      )}
    </div>
  )
}
