import { requiredAddress } from './addresses.mjs'

/** The newest email the test server "sent" to this address, once `matches` finds what it looks for in its text. */
export async function emailTo(to, matches) {
  for (let i = 0; i < 80; i++) {
    const res = await fetch(`${requiredAddress('API_ROOT')}/__e2e/last-email?to=${encodeURIComponent(to)}`)
    const found = res.ok ? matches.exec((await res.json()).text)?.[0] : null
    if (found) return found
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error(`no email to ${to} with ${matches}`)
}
export const confirmLink = (to) => emailTo(to, /https?:\/\/\S+\/verify-email\S+/)
export const joinLink = (to) => emailTo(to, /https?:\/\/\S+\/join\S+/)

/** A signed-in owner of a shop with a product and a way to pay: confirms their email and opens the shop. */
export async function openShop(page, email) {
  await page.goto(await confirmLink(email))
  await page.getByRole('button', { name: 'Confirm email' }).click()
  await page.getByText(`${email} is confirmed.`).waitFor()
  await page.getByRole('link', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Open shop' }).click()
  await page.getByText('Your shop is open').first().waitFor()
}
