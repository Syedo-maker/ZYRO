import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './fonts'
import './index.css'
import App from './App.tsx'
import { callThisSite } from './lib/apiClient'
import { watchForErrors } from './lib/errorReports'
import { findOwnDomain, setOwnDomain } from './lib/shopDomain'

watchForErrors()

const root = createRoot(document.getElementById('root')!)

async function start() {
  try {
    const shop = await findOwnDomain()
    setOwnDomain(shop)
    if (shop) callThisSite()
  } catch {
    root.render(
      <main className="flex min-h-screen flex-col items-center justify-center gap-5 bg-bg p-6 text-text">
        <p>This page did not load.</p>
        <button type="button" onClick={() => window.location.reload()} className="min-h-11 font-medium underline underline-offset-4">Try again</button>
      </main>,
    )
    return
  }
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
void start()
