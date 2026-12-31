import { Link } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import type { MyStore } from '../../types/store'

/** On every page of a shop ZYRO keeps closed: why, and where to answer. */
export function PauseNotice({ shop }: { shop: MyStore }) {
  return (
    <div className="mb-5 print:hidden">
      <Alert>
        ZYRO has paused {shop.name}, so customers see it as closed. {shop.pausedReason}{' '}
        <Link to="/contact" className="font-semibold underline underline-offset-4">Contact ZYRO</Link>
      </Alert>
    </div>
  )
}
