import { Link } from 'react-router-dom'
import { ChevronRight, type LucideIcon } from 'lucide-react'

export interface Task {
  text: string
  to: string
  icon: LucideIcon
}

/** What waits for this person, each a link to the page where it is done. Fills the panel it is in. */
export function TaskList({ tasks }: { tasks: Task[] }) {
  if (tasks.length === 0) return <p className="text-text-secondary">Nothing to do right now.</p>
  return (
    <ul role="list" className="-mx-5 -mb-5 border-t border-border">
      {tasks.map((t) => (
        <li key={t.text} className="border-b border-border last:border-0">
          <Link to={t.to} className="flex min-h-14 items-center gap-3 px-5 font-medium -outline-offset-2 hover:bg-subtle">
            <t.icon aria-hidden="true" className="h-5 w-5 shrink-0 text-text-secondary" strokeWidth={1.75} />
            <span className="flex-1">{t.text}</span>
            <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-text-muted" />
          </Link>
        </li>
      ))}
    </ul>
  )
}
