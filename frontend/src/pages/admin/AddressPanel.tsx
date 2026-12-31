import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Check, Copy } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Panel } from '../../components/page/PageHeader'
import { ShopLinkField } from '../../components/shop/ShopLinkField'
import { Alert } from '../../components/ui/Alert'
import { Button, rowActionStyles } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { Input } from '../../components/ui/Input'
import { Spinner } from '../../components/ui/Spinner'
import { useToast } from '../../components/ui/useToast'
import { useAuth } from '../../context/AuthContext'
import { errorMessage } from '../../lib/ordersApi'
import { storeSettingsApi, type DnsRecord, type ShopDomain } from '../../lib/storeSettingsApi'
import { isValidSlug, storeLink } from '../../lib/storeSlug'
import { useSlugCheck } from '../../lib/useSlugCheck'
import type { MyStore } from '../../types/store'

const LINK = 'break-all font-medium underline-offset-4 hover:underline'

function AddressDialog({ shop, before, onClose, onChanged }: { shop: MyStore; before: string[]; onClose: () => void; onChanged: () => Promise<void> }) {
  const [slug, setSlug] = useState(shop.slug)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const state = useSlugCheck(slug, undefined, [shop.slug, ...before])
  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await storeSettingsApi.setAddress(shop.id, slug)
      await onChanged()
    } catch (err) {
      setError(errorMessage(err, 'Could not change the link.'))
      setBusy(false)
    }
  }
  return (
    <Dialog open title="Change your link" onClose={onClose}>
      <form onSubmit={(e) => void save(e)} className="flex flex-col gap-5">
        <ShopLinkField value={slug} state={state} onChange={setSlug} />
        <p className="text-sm text-text-secondary">Links you already shared still open your shop.</p>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy} disabled={slug === shop.slug || !isValidSlug(slug) || state === 'taken' || state === 'invalid'}>Change link</Button>
        </div>
      </form>
    </Dialog>
  )
}

function DomainDialog({ shop, onClose, onAdded }: { shop: MyStore; onClose: () => void; onAdded: (view: ShopDomain) => void }) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      // Copied from an address bar, it comes with more than the name.
      onAdded(await storeSettingsApi.setDomain(shop.id, name.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')))
    } catch (err) {
      setError(errorMessage(err, 'Could not add this domain.'))
      setBusy(false)
    }
  }
  return (
    <Dialog open title="Add your domain" onClose={onClose}>
      <form onSubmit={(e) => void save(e)} className="flex flex-col gap-5">
        <Input id="own-domain" label="Domain" required autoCapitalize="none" spellCheck={false} inputMode="url" placeholder="yourshop.com" value={name} onChange={(e) => setName(e.target.value)} />
        <p className="text-sm text-text-secondary">One you have bought already, from any domain company.</p>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>Add domain</Button>
        </div>
      </form>
    </Dialog>
  )
}

function CopyValue({ label, value }: { label: string; value: string }) {
  const toast = useToast()
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      toast.success('Copied')
    } catch {
      window.prompt('Copy this', value)
    }
  }
  return (
    <div className="min-w-0">
      <dt className="text-sm text-text-secondary">{label}</dt>
      <dd className="flex items-start gap-1">
        <span className="min-w-0 break-all py-1.5 text-sm">{value}</span>
        <button type="button" aria-label={`Copy ${value}`} onClick={() => void copy()} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-text-secondary hover:text-text">
          <Copy aria-hidden="true" className="h-4 w-4" />
        </button>
      </dd>
    </div>
  )
}

function Records({ records }: { records: DnsRecord[] }) {
  return (
    <ul role="list" aria-label="Records to add" className="divide-y divide-border border-y border-border">
      {records.map((r) => (
        <li key={`${r.type} ${r.name} ${r.value}`} className="py-3">
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[5rem_minmax(0,1fr)_minmax(0,1.6fr)_4.5rem]">
            <div>
              <dt className="text-sm text-text-secondary">Type</dt>
              <dd className="py-1.5 text-sm">{r.type}</dd>
            </div>
            <CopyValue label="Name" value={r.name} />
            <CopyValue label="Value" value={r.value} />
            <div className="sm:self-center">
              <dt className="sr-only">Status</dt>
              <dd className="text-sm">
                {r.found ? <span className="inline-flex items-center gap-1 text-success"><Check aria-hidden="true" className="h-4 w-4" />Found</span> : <span className="text-text-secondary">{r.optional ? 'Optional' : 'Missing'}</span>}
              </dd>
            </div>
          </dl>
        </li>
      ))}
    </ul>
  )
}

/** Where customers find the shop: its link at ZYRO, and its own domain. */
export function AddressPanel({ shop }: { shop: MyStore }) {
  const { refreshStores } = useAuth()
  const toast = useToast()
  const [view, setView] = useState<ShopDomain | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [asking, setAsking] = useState<'link' | 'domain' | 'remove' | null>(null)
  const [busy, setBusy] = useState(false)
  const close = () => setAsking(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      const now = await storeSettingsApi.domain(shop.id)
      setView(now)
      return now
    } catch (e) {
      setError(errorMessage(e, 'Could not load your web address.'))
      return null
    }
  }, [shop.id])
  useEffect(() => {
    void load()
  }, [load])

  async function look() {
    setBusy(true)
    const now = await load()
    setBusy(false)
    if (now?.domain?.ready) toast.success(`${now.domain.name} opens your shop`)
  }
  async function remove() {
    setBusy(true)
    try {
      setView(await storeSettingsApi.setDomain(shop.id, null))
      toast.success('Domain removed')
    } catch (e) {
      setError(errorMessage(e, 'Could not remove the domain.'))
    } finally {
      setBusy(false)
      close()
    }
  }

  const link = storeLink(window.location.host, shop.slug)
  const domain = view?.domain
  return (
    <Panel title="Web address">
      <div className="flex items-center justify-between gap-4">
        <a href={`/s/${shop.slug}`} target="_blank" rel="noreferrer" className={LINK}>{link}</a>
        <button type="button" className={rowActionStyles()} disabled={!view} onClick={() => setAsking('link')}>Change</button>
      </div>
      {error && <div className="mt-4"><Alert>{error}</Alert></div>}
      {!view && !error && <Spinner label="Loading" />}
      {view && (view.available || domain) && (
        <div className="mt-4 border-t border-border pt-4">
          {!domain ? (
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <p className="text-sm text-text-secondary">Use your own domain, such as yourshop.com</p>
              {view.included ? (
                <button type="button" className={rowActionStyles()} onClick={() => setAsking('domain')}>Add domain</button>
              ) : (
                <Link to="/admin/billing" className={`${rowActionStyles()} inline-flex items-center`}>Upgrade to Pro</Link>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  {domain.ready ? <a href={`https://${domain.name}`} target="_blank" rel="noreferrer" className={LINK}>{domain.name}</a> : <p className="break-all font-medium">{domain.name}</p>}
                  <p className="mt-1 text-sm text-text-secondary">
                    {domain.ready ? (view.included ? 'Opens your shop' : 'Your plan no longer includes your own domain, so it leads to the link above.') : 'Not connected yet. Add these records where you bought it. We email you when it works, usually within a few hours.'}
                  </p>
                </div>
                <button type="button" className={rowActionStyles('danger')} onClick={() => setAsking('remove')}>Remove</button>
              </div>
              {!domain.ready && (
                <>
                  <Records records={domain.records} />
                  <Button type="button" variant="secondary" loading={busy} onClick={() => void look()} className="self-start">Check again</Button>
                </>
              )}
            </div>
          )}
        </div>
      )}
      {asking === 'link' && (
        <AddressDialog
          shop={shop}
          before={view?.oldAddresses ?? []}
          onClose={close}
          onChanged={async () => {
            await refreshStores()
            await load()
            close()
            toast.success('Your link is changed')
          }}
        />
      )}
      {asking === 'domain' && <DomainDialog shop={shop} onClose={close} onAdded={(next) => { setView(next); close() }} />}
      <Dialog open={asking === 'remove'} title="Remove your domain?" onClose={close}>
        <p className="text-text-secondary">{domain?.name} stops opening your shop. Customers find it at {link}.</p>
        <div className="mt-6 flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={close}>Cancel</Button>
          <Button type="button" loading={busy} onClick={() => void remove()}>Remove domain</Button>
        </div>
      </Dialog>
    </Panel>
  )
}
