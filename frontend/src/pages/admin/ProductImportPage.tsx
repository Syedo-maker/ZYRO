import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { PageHeader, Panel } from '../../components/page/PageHeader'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Button, buttonStyles } from '../../components/ui/Button'
import { formatMoney } from '../../lib/format'
import { errorMessage } from '../../lib/ordersApi'
import { ownerCatalogApi, type ImportPart, type ImportPreview } from '../../lib/productsApi'
import { storefrontApi } from '../../lib/storefrontApi'
import { NeedsPermission } from './NeedsPermission'

const MAX_BYTES = 5 * 1024 * 1024
const n = (count: number, what = 'product') => `${count.toLocaleString()} ${what}${count === 1 ? '' : 's'}`
const EXAMPLE = [
  'Title,Description,Category,Price,Stock,SKU,Option 1,Value 1,Option 2,Value 2',
  'Cotton shirt,Soft everyday shirt,Shirts,1500,12,SHIRT-S-RED,Size,Small,Colour,Red',
  'Cotton shirt,,,1500,8,SHIRT-M-RED,Size,Medium,Colour,Red',
  'Tea mug,Holds 300 ml,Kitchen,450,30,MUG-1,,,,',
].join('\r\n')

type Step =
  | { at: 'choose' }
  | { at: 'reading' }
  | { at: 'preview'; preview: ImportPreview }
  | { at: 'saving' | 'done' | 'stopped'; result: Pick<ImportPart, 'total' | 'done' | 'created' | 'updated' | 'failed'> }

/** Products from a spreadsheet: choose the file, see what would happen, then save. */
function ImportContent() {
  const { activeStore } = useAuth()
  const storeId = activeStore!.id
  const [step, setStep] = useState<Step>({ at: 'choose' })
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [currency, setCurrency] = useState('USD')
  const file = useRef<HTMLInputElement>(null)
  const csv = useRef('')
  const saving = step.at === 'saving'

  useEffect(() => {
    storefrontApi.getStore(storeId).then((s) => setCurrency(s.currency)).catch(() => undefined)
  }, [storeId])

  // Closing the tab stops the import between two parts, so ask first.
  useEffect(() => {
    if (!saving) return
    const ask = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [saving])

  async function choose(chosen: File | undefined) {
    if (file.current) file.current.value = ''
    if (!chosen) return
    setError(null)
    if (/\.xlsx?$/i.test(chosen.name)) return setError('This is an Excel file. In Excel choose File, Save As, "CSV UTF-8", and choose that file here.')
    if (chosen.size > MAX_BYTES) return setError('The file is larger than 5 MB. Split it into smaller files.')
    setName(chosen.name)
    setStep({ at: 'reading' })
    try {
      csv.current = await chosen.text()
      setStep({ at: 'preview', preview: await ownerCatalogApi.previewImport(storeId, csv.current) })
    } catch (e) {
      setError(errorMessage(e, 'This file could not be read.'))
      setStep({ at: 'choose' })
    }
  }

  async function save(from: Pick<ImportPart, 'total' | 'done' | 'created' | 'updated' | 'failed'>) {
    setError(null)
    let result = from
    setStep({ at: 'saving', result })
    try {
      do {
        const part = await ownerCatalogApi.importPart(storeId, csv.current, result.done)
        result = { total: part.total, done: part.done, created: result.created + part.created, updated: result.updated + part.updated, failed: [...result.failed, ...part.failed] }
        setStep({ at: 'saving', result })
      } while (result.done < result.total)
      setStep({ at: 'done', result })
    } catch (e) {
      setError(errorMessage(e, 'The import stopped. What was saved so far is kept.'))
      setStep({ at: 'stopped', result })
    }
  }

  function example() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([EXAMPLE], { type: 'text/csv' }))
    a.download = 'zyro-products-example.csv'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const again = <Button variant="secondary" onClick={() => file.current?.click()}>Choose another file</Button>
  return (
    <div className="flex max-w-4xl flex-col gap-5">
      <PageHeader title="Import products" />
      <input ref={file} type="file" accept=".csv,text/csv,.xlsx,.xls" aria-label="CSV file" hidden onChange={(e) => void choose(e.target.files?.[0])} />
      {error && <Alert>{error}</Alert>}

      {(step.at === 'choose' || step.at === 'reading') && (
        <Panel title="Choose a CSV file">
          <p className="max-w-prose text-sm text-text-secondary">A file exported from Shopify or from ZYRO works as it is. Nothing is saved until you have seen what will change.</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button loading={step.at === 'reading'} onClick={() => file.current?.click()}>{step.at === 'reading' ? 'Reading the file' : 'Choose file'}</Button>
            <Button variant="secondary" onClick={example}>Download an example</Button>
          </div>
        </Panel>
      )}

      {step.at === 'preview' && <Preview preview={step.preview} name={name} currency={currency} again={again} onSave={() => void save({ total: step.preview.total, done: 0, created: 0, updated: 0, failed: [] })} />}

      {(step.at === 'saving' || step.at === 'done' || step.at === 'stopped') && (
        <Panel title={step.at === 'saving' ? `Saving ${n(step.result.total)}` : step.at === 'done' ? 'Import finished' : 'Import stopped'}>
          <div role="progressbar" aria-label="Import" aria-valuemin={0} aria-valuemax={step.result.total} aria-valuenow={step.result.done} className="h-2 overflow-hidden rounded-full bg-subtle">
            <div className="h-full origin-left bg-brand" style={{ transform: `scaleX(${step.result.total ? step.result.done / step.result.total : 1})` }} />
          </div>
          <p className="mt-3 text-sm" role="status">
            {n(step.result.created)} added, {step.result.updated.toLocaleString()} updated{step.result.failed.length > 0 && `, ${step.result.failed.length.toLocaleString()} not saved`}.
            {step.at === 'saving' && ' Keep this page open.'}
          </p>
          {step.result.failed.length > 0 && step.at !== 'saving' && (
            <ul role="list" aria-label="Not saved" className="mt-4 flex max-h-80 flex-col divide-y divide-border overflow-y-auto border-t border-border text-sm">
              {step.result.failed.map((f) => <li key={f.line} className="py-2.5"><span className="font-medium">Line {f.line}, {f.title || 'no title'}</span>: {f.problem}</li>)}
            </ul>
          )}
          {step.at !== 'saving' && (
            <div className="mt-5 flex flex-wrap gap-2">
              {step.at === 'stopped' ? <Button onClick={() => void save(step.result)}>Go on with the import</Button> : <Link to="/admin/products" className={buttonStyles()}>See products</Link>}
              {again}
            </div>
          )}
        </Panel>
      )}
    </div>
  )
}

function Preview({ preview: p, name, currency, again, onSave }: { preview: ImportPreview; name: string; currency: string; again: React.ReactNode; onSave: () => void }) {
  const good = p.create + p.update - p.overPlan
  return (
    <div className="flex flex-col gap-5">
      <Panel title={name}>
        <dl className="grid grid-cols-3 gap-4">
          {([['New', p.create], ['To update', p.update], ['With a problem', p.errors]] as const).map(([label, value]) => (
            <div key={label} className="flex flex-col-reverse gap-1">
              <dt className="text-sm text-text-secondary">{label}</dt>
              <dd className={`font-serif text-4xl leading-none tracking-tight ${label === 'With a problem' && value > 0 ? 'text-danger' : ''}`}>{value.toLocaleString()}</dd>
            </div>
          ))}
        </dl>
        {p.overPlan > 0 && <div className="mt-5"><Alert tone="info">Your plan has room for {n(p.create - p.overPlan)} more, so {p.overPlan.toLocaleString()} will not be added. <Link to="/admin/billing" className="font-semibold underline underline-offset-2">See plans</Link></Alert></div>}
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Button disabled={good === 0} onClick={onSave}>Import {n(good)}</Button>
          {again}
        </div>
      </Panel>
      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        <table className="w-full text-left text-sm" aria-label="What will change">
          <thead className="text-text-secondary">
            <tr>
              <th scope="col" className="hidden py-2.5 pl-5 pr-3 font-medium sm:table-cell">Line</th>
              <th scope="col" className="py-2.5 pl-5 pr-3 font-medium sm:pl-3">Product</th>
              <th scope="col" className="hidden px-3 py-2.5 font-medium sm:table-cell">Price</th>
              <th scope="col" className="py-2.5 pl-3 pr-5 font-medium">What happens</th>
            </tr>
          </thead>
          <tbody>
            {p.rows.map((r) => (
              <tr key={r.line} className="border-t border-border align-top">
                <td className="hidden py-3 pl-5 pr-3 tabular-nums text-text-secondary sm:table-cell">{r.line}</td>
                <td className="w-full max-w-0 py-3 pl-5 pr-3 sm:pl-3">
                  <span className="block truncate font-medium">{r.title || 'No title'}</span>
                  {r.variants > 0 && <span className="text-text-secondary">{n(r.variants, 'variant')}</span>}
                  {r.problem && <span className="block break-words text-danger">{r.problem}</span>}
                </td>
                <td className="hidden whitespace-nowrap px-3 py-3 tabular-nums sm:table-cell">{r.price === null ? '' : formatMoney(r.price, currency)}</td>
                <td className="whitespace-nowrap py-3 pl-3 pr-5">{r.action === 'error' ? <Badge tone="danger">Skipped</Badge> : r.action === 'create' ? 'Added' : 'Updated'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {p.total > p.rows.length && <p className="border-t border-border px-5 py-3 text-sm text-text-secondary">And {(p.total - p.rows.length).toLocaleString()} more.</p>}
      </div>
    </div>
  )
}

export function ProductImportPage() {
  return (
    <NeedsPermission permission="products_write" title="Import products" what="Importing products needs the Products permission">
      <ImportContent />
    </NeedsPermission>
  )
}
