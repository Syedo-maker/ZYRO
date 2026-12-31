import type { OwnerProduct, ProductInput, ProductVariant } from '../types/api.ts'

/**
 * The options and variants of a product while its form is open. Every combination has its own row of typed
 * text, found by the ids of its values rather than their words, so renaming "Rad" to "Red" keeps the row
 * (and its stock and history on the server). A product without options is the single row with the empty key,
 * which is what an added option starts from and what removing the last one returns to.
 */

export interface VariantRow {
  /** The saved variant, when there is one. */
  id?: string
  price: string
  sku: string
  cost: string
  stock: string
  /** What the server has, so that only a changed count is sent: something may be sold while the form is open. */
  savedStock?: number
  image: string
}
export interface OptionDraft {
  id: string
  name: string
  values: { id: string; text: string }[]
}
export interface Matrix {
  options: OptionDraft[]
  rows: Record<string, VariantRow>
  /** Combinations the shop does not sell. */
  removed: string[]
}

export const MAX_OPTIONS = 3
export const MAX_VARIANTS = 100

let next = 0
const newId = () => `n${++next}`
const text = (n: number | null | undefined) => (n == null ? '' : String(n))

export const EMPTY_ROW: VariantRow = { price: '', sku: '', cost: '', stock: '', image: '' }

export function matrixOf(p: OwnerProduct | undefined): Matrix {
  if (!p) return { options: [], rows: { '': EMPTY_ROW }, removed: [] }
  if (p.variants.length === 0) {
    return { options: [], rows: { '': { price: text(p.actualPrice), sku: p.sku ?? '', cost: text(p.costPrice), stock: text(p.stock), savedStock: p.stock, image: '' } }, removed: [] }
  }
  const options = p.options.map((o) => ({ id: newId(), name: o.name, values: o.values.map((t) => ({ id: newId(), text: t })) }))
  const rows: Matrix['rows'] = {}
  for (const v of p.variants) {
    const key = v.values.map((t, i) => options[i].values.find((x) => x.text === t)!.id).join('|')
    rows[key] = { id: v.id, price: text(v.actualPrice), sku: v.sku ?? '', cost: text(v.costPrice), stock: text(v.stock), savedStock: v.stock, image: v.image ?? '' }
  }
  const m: Matrix = { options, rows, removed: [] }
  return { ...m, removed: allKeys(options).filter((k) => !rows[k]) }
}

/** Every combination of the values that have a name, in the order they are shown. */
function allKeys(options: OptionDraft[]): string[] {
  const filled = options.map((o) => o.values.filter((v) => v.text.trim()))
  if (filled.some((v) => v.length === 0)) return []
  return filled.reduce<string[]>((keys, values, i) => (i === 0 ? values.map((v) => v.id) : keys.flatMap((k) => values.map((v) => `${k}|${v.id}`))), [''])
}

const wordsOf = (m: Matrix, key: string) => key.split('|').map((id, i) => m.options[i].values.find((v) => v.id === id)!.text.trim())

/** The rows to show and save. An option still without a value is not there yet. */
export function variantsOf(m: Matrix): { key: string; title: string; values: string[]; row: VariantRow }[] {
  if (m.options.length === 0) return []
  return allKeys(m.options)
    .filter((k) => !m.removed.includes(k))
    .map((key) => ({ key, values: wordsOf(m, key), title: wordsOf(m, key).join(', '), row: m.rows[key] ?? startRow(m) }))
}

/** A combination that is new: priced as the first one, with nothing in stock. */
function startRow(m: Matrix): VariantRow {
  const like = Object.values(m.rows)[0] ?? EMPTY_ROW
  return { ...EMPTY_ROW, price: like.price, cost: like.cost, stock: '0' }
}

export const setRow = (m: Matrix, key: string, changes: Partial<VariantRow>): Matrix => ({ ...m, rows: { ...m.rows, [key]: { ...(m.rows[key] ?? startRow(m)), ...changes } } })

/** One price, cost or stock for every variant. */
export function setAll(m: Matrix, field: 'price' | 'cost' | 'stock', value: string): Matrix {
  return variantsOf(m).reduce((acc, v) => setRow(acc, v.key, { [field]: value }), m)
}

export const removeRow = (m: Matrix, key: string): Matrix => ({ ...m, removed: [...m.removed, key] })
export const restoreRows = (m: Matrix): Matrix => ({ ...m, removed: [] })

/** What each row was, under the keys of a changed list of options; the first to claim a key has it. */
function rekey(m: Matrix, options: OptionDraft[], to: (key: string) => string): Matrix {
  const rows: Matrix['rows'] = {}
  for (const [key, row] of Object.entries(m.rows)) rows[to(key)] ??= row
  return { options, rows, removed: [...new Set(m.removed.map(to))].filter((k) => !rows[k]) }
}

/** Stock is kept under the product itself or under its variants, so going from one to the other sends every count again. */
const asNew = (m: Matrix): Matrix => ({ ...m, rows: Object.fromEntries(Object.entries(m.rows).map(([k, r]) => [k, { ...r, id: undefined, savedStock: undefined }])) })

/** The existing rows go to the new option's first value, so nothing typed or in stock is lost. */
export function addOption(m: Matrix, name: string): Matrix {
  const first = { id: newId(), text: '' }
  return rekey(m.options.length === 0 ? asNew(m) : m, [...m.options, { id: newId(), name, values: [first] }], (k) => (k ? `${k}|${first.id}` : first.id))
}

/** Combinations that become the same thing keep the first one's row. */
export function removeOption(m: Matrix, id: string): Matrix {
  const at = m.options.findIndex((o) => o.id === id)
  const shown = variantsOf(m)
  // In the order on screen, so the row that stays is the first one the owner sees.
  const ordered = { ...m, rows: Object.fromEntries(shown.length ? shown.map((v) => [v.key, v.row]) : Object.entries(m.rows)), removed: [] }
  return rekey(m.options.length === 1 ? asNew(ordered) : ordered, m.options.filter((o) => o.id !== id), (k) => k.split('|').filter((_, i) => i !== at).join('|'))
}

const changeOption = (m: Matrix, id: string, change: (o: OptionDraft) => OptionDraft): Matrix => ({ ...m, options: m.options.map((o) => (o.id === id ? change(o) : o)) })
export const renameOption = (m: Matrix, id: string, name: string) => changeOption(m, id, (o) => ({ ...o, name }))
export const setValue = (m: Matrix, id: string, valueId: string, words: string) =>
  changeOption(m, id, (o) => ({ ...o, values: o.values.map((v) => (v.id === valueId ? { ...v, text: words } : v)) }))
export const removeValue = (m: Matrix, id: string, valueId: string) =>
  // The last one is emptied rather than taken away, so the word typed next takes over its rows.
  changeOption(m, id, (o) => ({ ...o, values: o.values.length === 1 ? [{ ...o.values[0], text: '' }] : o.values.filter((v) => v.id !== valueId) }))
/** Adds one or several ("S, M, L"); words already there are left out. */
export function addValues(m: Matrix, id: string, words: string): Matrix {
  return changeOption(m, id, (o) => {
    const have = new Set(o.values.map((v) => v.text.trim().toLowerCase()).filter(Boolean))
    const fresh = words.split(',').map((w) => w.trim()).filter((w) => w && !have.has(w.toLowerCase()) && have.add(w.toLowerCase()))
    // The empty first value of an option just added takes the first of them.
    const values = [...o.values]
    if (values.length === 1 && !values[0].text.trim() && fresh.length) values[0] = { ...values[0], text: fresh.shift()! }
    return { ...o, values: [...values, ...fresh.map((t) => ({ id: newId(), text: t }))] }
  })
}

/** What stops this from being saved, in words for the owner; null when nothing does. */
export function matrixProblem(m: Matrix): string | null {
  if (m.options.length === 0) return null
  if (m.options.some((o) => !o.name.trim())) return 'Give every option a name, such as Size'
  const names = m.options.map((o) => o.name.trim().toLowerCase())
  if (new Set(names).size !== names.length) return 'Two options have the same name'
  for (const o of m.options) {
    const words = o.values.map((v) => v.text.trim().toLowerCase()).filter(Boolean)
    if (words.length === 0) return `Add at least one value to ${o.name.trim()}`
    if (new Set(words).size !== words.length) return `${o.name.trim()} has the same value twice`
  }
  const rows = variantsOf(m)
  if (rows.length === 0) return 'Keep at least one variant, or remove the options'
  if (rows.length > MAX_VARIANTS) return `A product can have at most ${MAX_VARIANTS} variants. These options make ${rows.length}.`
  for (const v of rows) {
    if (!(Number(v.row.price) > 0)) return `Give ${v.title} a price`
    if (!/^\d+$/.test(v.row.stock.trim())) return `The stock of ${v.title} must be a whole number, 0 or more`
  }
  return null
}

const money = (t: string) => (t.trim() === '' ? null : Number(t))
const changedStock = (r: VariantRow) => (r.stock.trim() !== '' && Number(r.stock) !== r.savedStock ? { stock: Number(r.stock) } : {})

/** The part of the save that is about price, stock and options. */
export function matrixInput(m: Matrix): Pick<ProductInput, 'actualPrice' | 'stock' | 'sku' | 'costPrice' | 'options' | 'variants'> {
  if (m.options.length === 0) {
    const r = m.rows[''] ?? EMPTY_ROW
    return { actualPrice: Number(r.price), ...changedStock(r), sku: r.sku.trim() || null, costPrice: money(r.cost), options: [], variants: [] }
  }
  const rows = variantsOf(m)
  // A value no variant uses is still an option value the shopper would see greyed out for ever: leave it out.
  const used = m.options.map((_, i) => new Set(rows.map((v) => v.values[i])))
  return {
    actualPrice: lowestPrice(m),
    options: m.options.map((o, i) => ({ name: o.name.trim(), values: o.values.map((v) => v.text.trim()).filter((t) => used[i].has(t)) })),
    variants: rows.map(({ values, row }) => ({
      ...(row.id ? { id: row.id } : {}),
      values,
      actualPrice: Number(row.price),
      sku: row.sku.trim() || null,
      costPrice: money(row.cost),
      ...(row.image ? { image: row.image } : {}),
      ...changedStock(row),
    })),
  }
}

/** The price the product is listed at: its own, or the cheapest variant's. */
export function lowestPrice(m: Matrix): number {
  const prices = m.options.length === 0 ? [Number(m.rows['']?.price)] : variantsOf(m).map((v) => Number(v.row.price)).filter((n) => n > 0)
  return prices.length ? Math.min(...prices) : NaN
}

// ---- Choosing one, in a shop or at the register

/** The variant with these values chosen, or null while a choice is missing or that combination is not sold. */
export function chosenVariant<T extends Pick<ProductVariant, 'values'>>(variants: T[], chosen: (string | undefined)[]): T | null {
  return variants.find((v) => v.values.every((x, i) => x === chosen[i])) ?? null
}

/** Whether this value can still be had with what is chosen for the other options: 'gone' is not sold at all, 'out' is sold out. */
export function valueState(variants: Pick<ProductVariant, 'values' | 'stock'>[], chosen: (string | undefined)[], option: number, value: string): 'ok' | 'out' | 'gone' {
  const fits = variants.filter((v) => v.values[option] === value && v.values.every((x, i) => i === option || chosen[i] === undefined || chosen[i] === x))
  return fits.length === 0 ? 'gone' : fits.some((v) => v.stock > 0) ? 'ok' : 'out'
}
