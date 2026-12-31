type BadgeTone = 'success' | 'warning' | 'danger' | 'neutral' | 'ai'

// The word carries the meaning; the colour only repeats it. An AI badge always says "AI".
const TONE_CLASSES: Record<BadgeTone, string> = {
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
  neutral: 'bg-subtle text-text-secondary',
  ai: 'bg-ai-soft text-ai-ink',
}

export function Badge({ tone, children }: { tone: BadgeTone; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold leading-5 ${TONE_CLASSES[tone]}`}>
      {children}
    </span>
  )
}
