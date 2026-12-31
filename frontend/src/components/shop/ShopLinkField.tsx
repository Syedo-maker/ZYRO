import { cleanSlugInput, storeLink } from '../../lib/storeSlug'
import type { SlugCheck } from '../../lib/useSlugCheck'
import { Input } from '../ui/Input'

const MESSAGES: Record<Exclude<SlugCheck, 'idle'>, { text: string; className: string }> = {
  short: { text: 'Use at least 3 letters, numbers or dashes.', className: 'text-text-secondary' },
  checking: { text: 'Checking…', className: 'text-text-secondary' },
  available: { text: 'available', className: 'text-success' },
  taken: { text: 'already taken', className: 'text-danger' },
  invalid: { text: 'This address cannot be used. Try another.', className: 'text-danger' },
}

/** The shop's address as it is typed, the link it makes, and whether it is free (lib/useSlugCheck.ts). */
export function ShopLinkField({ value, state, onChange }: { value: string; state: SlugCheck; onChange: (slug: string) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Input
        id="storeSlug"
        label="Shop link"
        required
        pattern="[a-z0-9\-]{3,50}"
        title="3-50 lowercase letters, digits, or hyphens"
        autoCapitalize="none"
        spellCheck={false}
        aria-describedby="storeSlug-link storeSlug-status"
        value={value}
        onChange={(e) => onChange(cleanSlugInput(e.target.value))}
      />
      <span id="storeSlug-link" className="break-all text-xs text-text-secondary" aria-label="Web address">
        {storeLink(window.location.origin, value || 'your-shop')}
      </span>
      <span id="storeSlug-status" role="status" aria-live="polite" className={`text-xs font-semibold ${state === 'idle' ? '' : MESSAGES[state].className}`}>
        {state === 'idle' ? '' : MESSAGES[state].text}
      </span>
    </div>
  )
}
