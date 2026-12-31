// A signed-in visitor stays signed in when a session refresh overlaps or is cut short (the known issue
// found 2026-12-17; root cause found 2026-12-29). Each refresh rotates the token; the old one now keeps
// working for 30 seconds, so the browser is never left holding a token the server has already dropped.
//
//   1. Two tabs of one browser reload at the same moment: both refresh with the same cookie.
//   2. A refresh reaches the server (which rotates the token), but the page changes before its answer
//      arrives, so the new cookie is never stored; the next page refreshes with the old one.
//
// Needs the e2e API server and the web app:
//   WEB=http://localhost:5173 API_ROOT=http://localhost:5000 node e2e/auth-refresh-race.e2e.mjs
import { chromium } from 'playwright'
import { requiredAddress } from './addresses.mjs'

const WEB = requiredAddress('WEB')
const ROOT = requiredAddress('API_ROOT')
const PASS = `Refresh-${Date.now()}-x9!`
const suffix = Date.now().toString(36)

let failures = 0
const check = (label, ok, detail = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
}

async function customer(tag) {
  const email = `e2e-refresh-${tag}-${suffix}@example.com`
  const r = await fetch(`${ROOT}/api/v1/auth/register-customer`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: WEB },
    body: JSON.stringify({ email, password: PASS, name: 'Refresh check' }),
  })
  if (!r.ok) throw new Error(`could not register a test customer (${r.status})`)
  return email
}

async function login(page, email) {
  await page.goto(`${WEB}/login`)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(PASS)
  await page.getByRole('button', { name: /log in|log in/i }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 })
}

// On /privacy a signed-in visitor gets a logo that leads to their home; a signed-out one gets "Log in".
const signedIn = (page) => page.getByRole('link', { name: 'ZYRO, go to your home page' }).first().waitFor({ timeout: 10000 }).then(() => true, () => false)
const refreshCodes = (page) => {
  const codes = []
  page.on('response', (r) => { if (r.url().includes('/auth/refresh')) codes.push(r.status()) })
  return codes
}

const browser = await chromium.launch()
try {
  // ---- 1. Two tabs refresh at the same moment
  {
    const ctx = await browser.newContext()
    const one = await ctx.newPage()
    await login(one, await customer('tabs'))
    await one.goto(`${WEB}/privacy`)
    const two = await ctx.newPage()
    await two.goto(`${WEB}/privacy`)
    check('two tabs: both start logged in', (await signedIn(one)) && (await signedIn(two)))
    const codes = [...[one, two].map(refreshCodes)]
    // Hold each tab's refresh until both have been sent, then let both go together.
    let release
    const both = new Promise((r) => (release = r))
    let sent = 0
    await ctx.route('**/api/v1/auth/refresh', async (route) => {
      if (++sent === 2) release()
      await Promise.race([both, new Promise((r) => setTimeout(r, 5000))])
      await route.continue()
    })
    await Promise.all([one.reload(), two.reload()])
    const [a, b] = await Promise.all([signedIn(one), signedIn(two)])
    check('two tabs: both refreshes overlapped', sent >= 2, `${sent} sent`)
    check('two tabs: both refreshes work', codes.flat().length >= 2 && codes.flat().every((c) => c === 200), codes.flat().join(','))
    check('two tabs: both tabs are still logged in', a && b, `tab 1 ${a}, tab 2 ${b}`)
    await ctx.unroute('**/api/v1/auth/refresh')
    await one.reload()
    check('two tabs: still logged in on the next page load', await signedIn(one))
    await ctx.close()
  }

  // ---- 2. The page changes while a refresh answer is on its way
  {
    const ctx = await browser.newContext()
    const page = await ctx.newPage()
    await login(page, await customer('cut'))
    await page.goto(`${WEB}/privacy`)
    check('cut short: starts logged in', await signedIn(page))
    // The browser's cookie before the refresh. Playwright's route.fetch() shares the context's cookie
    // store, so after the server answers, the old cookie is put back: the browser never got the new one.
    const before = (await ctx.cookies()).find((c) => c.name === 'refreshToken')
    let reached
    const atServer = new Promise((r) => (reached = r))
    await page.route('**/api/v1/auth/refresh', async (route) => {
      const answer = await route.fetch() // the server has rotated the token
      await ctx.addCookies([before])
      reached(answer.status())
      await route.abort().catch(() => undefined) // the page has gone before the answer arrived
    }, { times: 1 })
    page.reload().catch(() => undefined)
    check('cut short: the interrupted refresh reached the server', (await atServer) === 200)
    const after = (await ctx.cookies()).find((c) => c.name === 'refreshToken')
    check('cut short: the browser still holds the old cookie', !!before && after?.value === before.value)
    const codes = refreshCodes(page)
    await page.goto(`${WEB}/privacy`)
    const ok = await signedIn(page)
    check('cut short: the next page refreshes with the old cookie and it works', codes.length >= 1 && codes[0] === 200, codes.join(',') || 'no refresh')
    check('cut short: the visitor is still logged in', ok)
    await ctx.close()
  }
} finally {
  await browser.close()
}

console.log(failures === 0 ? '\nAll refresh checks passed.' : `\n${failures} refresh check(s) failed.`)
process.exit(failures === 0 ? 0 : 1)
