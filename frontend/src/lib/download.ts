import { apiDownload } from './apiClient'

/** Saves a file from the API under a dated name. */
export async function downloadFile(path: string, name: string, type: 'csv' | 'json' = 'csv'): Promise<void> {
  const url = URL.createObjectURL(await apiDownload(path))
  const a = document.createElement('a')
  a.href = url
  a.download = `${name}-${new Date().toISOString().slice(0, 10)}.${type}`
  document.body.append(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
