// The store address helpers (src/lib/storeSlug.ts): what the sign-up form fills in from the store name,
// what it allows while the owner edits the address, and the link it previews. Every result must be
// something the server accepts (3 to 50 lowercase letters, digits or dashes).
//
// Run: npm test (Node's own test runner).
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { cleanSlugInput, isValidSlug, slugify, storeLink } from '../src/lib/storeSlug.ts'

describe('filling the address from the store name', () => {
  const cases: [string, string][] = [
    ['My Shop', 'my-shop'],
    ['  Chai & Clay Co.  ', 'chai-clay-co'],
    ['Café Lahore', 'cafe-lahore'],
    ['Ayesha’s   Boutique!!', 'ayesha-s-boutique'],
    ['---Hello---World---', 'hello-world'],
    ['ALL CAPS 2026', 'all-caps-2026'],
    ['دکان', ''],
  ]
  for (const [name, slug] of cases) it(`"${name}" becomes "${slug}"`, () => assert.equal(slugify(name), slug))

  it('stops at 50 characters and never ends on a dash', () => {
    const slug = slugify('a'.repeat(49) + ' b c')
    assert.ok(slug.length <= 50)
    assert.ok(!slug.endsWith('-'))
  })

  it('always gives an address the server accepts once it is long enough', () => {
    for (const name of ['My Shop', 'Chai & Clay Co.', 'Café Lahore', 'x'.repeat(80)]) assert.ok(isValidSlug(slugify(name)), name)
  })
})

describe('editing the address by hand', () => {
  it('lower-cases, turns spaces into dashes and drops anything unsafe', () => {
    assert.equal(cleanSlugInput('My Shop'), 'my-shop')
    assert.equal(cleanSlugInput('shop/../admin?x=1'), 'shopadminx1')
    assert.equal(cleanSlugInput('a  --  b'), 'a-b')
  })
  it('keeps a dash being typed at the end', () => {
    assert.equal(cleanSlugInput('my-'), 'my-')
  })
})

it('previews the link on this site', () => {
  assert.equal(storeLink('https://zyro.example/', 'my-shop'), 'https://zyro.example/s/my-shop')
})
