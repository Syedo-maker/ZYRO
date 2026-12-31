import { Panel } from '../../components/page/PageHeader'
import { Button } from '../../components/ui/Button'
import { useToast } from '../../components/ui/useToast'
import { API_BASE_URL } from '../../lib/apiClient'

/** The shop's products for Google Shopping, Facebook and Instagram: one address, read by them every day. */
export function ProductFeedPanel({ slug }: { slug: string }) {
  const toast = useToast()
  const link = new URL(`${API_BASE_URL}/seo/shops/${slug}/products.xml`, window.location.origin).href
  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      toast.success('Link copied')
    } catch {
      window.prompt('Copy this link', link)
    }
  }
  return (
    <Panel title="Google, Facebook and Instagram">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="max-w-xl text-sm text-text-secondary">Add this product link in Google Merchant Center or Meta Commerce Manager. Prices and stock stay up to date by themselves.</p>
        <Button variant="secondary" onClick={() => void copy()}>Copy product link</Button>
      </div>
    </Panel>
  )
}
