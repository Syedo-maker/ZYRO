import { FIELD, Input } from '../../../components/ui/Input'
import type { DeliveryDetails, DeliveryField } from '../../../lib/delivery'
import { PAKISTANI_CITIES, countries } from '../../../lib/places'

/** Where the parcel goes. The same few fields for every way to pay. */
export function AddressFields({ value, problems, onChange, onCityDone }: {
  value: DeliveryDetails
  problems: Partial<Record<DeliveryField, string>>
  onChange: (field: DeliveryField, value: string) => void
  /** The city is complete: chosen from the list, or the shopper left the field. */
  onCityDone: (city: string) => void
}) {
  const local = value.country === 'PK'
  const field = (name: DeliveryField, label: string, autoComplete: string, maxLength: number, more: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <Input id={`d-${name}`} label={label} autoComplete={`shipping ${autoComplete}`} maxLength={maxLength} value={value[name]} error={problems[name]} onChange={(e) => onChange(name, e.target.value)} {...more} />
  )
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {field('name', 'Full name', 'name', 120)}
      {field('phone', 'Phone number', 'tel', 32, { type: 'tel', placeholder: local ? '0300 1234567' : undefined })}
      <div className="sm:col-span-2">{field('line1', 'Address', 'address-line1', 200, { placeholder: local ? 'House, street, area' : undefined })}</div>
      {field('line2', 'Flat, floor (optional)', 'address-line2', 200)}
      {field('city', 'City', 'address-level2', 100, {
        list: local ? 'd-cities' : undefined,
        onChange: (e) => {
          onChange('city', e.target.value)
          if (local && PAKISTANI_CITIES.includes(e.target.value)) onCityDone(e.target.value)
        },
        onBlur: (e) => onCityDone(e.target.value),
      })}
      <datalist id="d-cities">{PAKISTANI_CITIES.map((c) => <option key={c} value={c} />)}</datalist>
      {!local && field('state', 'State or region (optional)', 'address-level1', 100)}
      {!local && field('postalCode', 'Postal code (optional)', 'postal-code', 32)}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="d-country" className="text-sm font-medium">Country</label>
        <select id="d-country" autoComplete="shipping country" value={value.country} onChange={(e) => onChange('country', e.target.value)} className={`h-11 w-full border-border-input ${FIELD}`}>
          {countries().map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
        </select>
      </div>
      {field('email', 'Email (optional)', 'email', 254, { type: 'email' })}
    </div>
  )
}
