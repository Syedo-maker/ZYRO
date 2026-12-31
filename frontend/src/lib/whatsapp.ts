/**
 * A link that opens WhatsApp with a message ready to send. Numbers are typed in many ways; WhatsApp
 * wants the country code and digits only. A local number ("0300 1234567") is read as Pakistani unless
 * the address says another country, whose code we do not guess: then there is no link.
 */
export function whatsappLink(phone: string | null | undefined, message: string, country?: string | null): string | null {
  const typed = (phone ?? '').trim()
  let digits = typed.replace(/\D/g, '')
  if (typed.startsWith('+')) digits = digits.replace(/^920/, '92')
  else if (digits.startsWith('00')) digits = digits.slice(2)
  else if (digits.startsWith('92') && digits.length >= 12) digits = digits.replace(/^920/, '92')
  else if (country && country.toUpperCase() !== 'PK') return null
  else digits = `92${digits.replace(/^0/, '')}`
  if (digits.length < 10 || digits.length > 15) return null
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
}

export const trackingLink = (token: string) => `${window.location.origin}/track/${token}`
