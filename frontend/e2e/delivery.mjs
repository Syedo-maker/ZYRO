// The checkout form, filled the way a shopper fills it. Shared by every browser check that buys something.
const PLACES = {
  PK: { phone: '0300 1234567', line1: '12 Mall Road', city: 'Lahore' },
  US: { phone: '212 555 0100', line1: '240 Baker Street', city: 'Boston', state: 'MA', postalCode: '02101' },
}

export async function fillDelivery(page, { name = 'Ayesha Khan', country = 'PK', email, ...more } = {}) {
  const at = { ...PLACES[country], ...more }
  await page.getByLabel('Full name').fill(name)
  await page.getByLabel('Phone number').fill(at.phone)
  await page.getByLabel('Address', { exact: true }).fill(at.line1)
  await page.getByLabel('Country').selectOption(country)
  await page.getByLabel('City').fill(at.city)
  if (at.state) await page.getByLabel('State or region (optional)').fill(at.state)
  if (at.postalCode) await page.getByLabel('Postal code (optional)').fill(at.postalCode)
  if (email) await page.getByLabel('Email (optional)').fill(email)
  // Leaving the city asks for what delivery there costs.
  await page.getByLabel('Full name').focus()
}
