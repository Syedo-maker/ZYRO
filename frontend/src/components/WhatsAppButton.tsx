import { MessageCircle } from 'lucide-react'
import { whatsappLink } from '../lib/whatsapp'
import { buttonStyles } from './ui/Button'

/** Opens WhatsApp with a message ready to send. Nothing is shown for a number WhatsApp cannot open. */
export function WhatsAppButton({ phone, country, message, label = 'Message on WhatsApp', className = '' }: { phone: string | null | undefined; country?: string | null; message: string; label?: string; className?: string }) {
  const href = whatsappLink(phone, message, country)
  if (!href) return null
  return (
    <a href={href} target="_blank" rel="noreferrer" className={buttonStyles({ variant: 'secondary', className })}>
      <MessageCircle aria-hidden="true" className="h-4 w-4" />
      {label}
    </a>
  )
}
