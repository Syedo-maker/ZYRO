// The help centre's guides (src/lib/helpGuides.ts): every link leads to a page that exists, and people find a
// guide with the words they would use.
//
// Run: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GUIDES, searchGuides } from '../src/lib/helpGuides.ts'
import { findRoute } from '../src/lib/routeMap.ts'

const slugs = (q: string) => searchGuides(q).map((g) => g.slug)

test('every link in a guide leads to a real page', () => {
  for (const g of GUIDES) {
    const text = [...g.steps, ...(g.notes ?? [])].join(' ')
    const links = [...text.matchAll(/\]\(([^)?]+)/g)].map((m) => m[1])
    for (const to of [...links, ...(g.open ? [g.open.to] : [])]) assert.notEqual(findRoute(to)?.entry.area ?? 'error', 'error', `${g.slug}: ${to}`)
  }
})

test('guides are short, and no two share an address', () => {
  assert.equal(new Set(GUIDES.map((g) => g.slug)).size, GUIDES.length)
  for (const g of GUIDES) assert.ok(g.steps.length <= 5 && (g.notes ?? []).length <= 3, g.slug)
})

test('the search finds a guide by the words people use, those in a title first', () => {
  assert.equal(searchGuides('').length, GUIDES.length)
  assert.equal(slugs('refund')[0], 'returns-and-refunds')
  assert.ok(slugs('whatsapp receipt').includes('sell-in-person'))
  assert.ok(slugs("shop's data").includes('download-or-delete-your-shop'))
  assert.ok(slugs('lost phone').includes('keep-your-account-safe'))
  assert.deepEqual(slugs('zebra'), [])
})
