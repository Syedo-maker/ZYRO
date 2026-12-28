import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'

// Every browser spec must take its addresses from WEB and API_ROOT, with the usual local ports only
// as the default. Then a spec can run against test servers on other ports, and never touches the
// local servers on 5000 and 5173 by accident (28 Dec 2026: one spec created a test shop in the
// owner's local database because its ports were written in).
const DIR = new URL('../e2e/', import.meta.url)
const specs = readdirSync(DIR).filter((f) => f.endsWith('.mjs'))

test('no browser spec has the local ports written in, except as the default of WEB or API_ROOT', () => {
  const bad: string[] = []
  for (const f of specs) {
    readFileSync(new URL(f, DIR), 'utf8').split('\n').forEach((line, i) => {
      if (/^\s*(\/\/|\*)/.test(line)) return // comments
      for (const m of line.matchAll(/localhost:(5000|5173)/g)) {
        const before = line.slice(0, m.index)
        const env = m[1] === '5173' ? 'WEB' : 'API_ROOT'
        if (!new RegExp(`process\\.env\\.${env} \\?\\? '(http://)?$`).test(before)) bad.push(`${f}:${i + 1}`)
      }
    })
  }
  assert.deepEqual(bad, [], `ports written in: ${bad.length}\n${bad.join('\n')}`)
})

test('the check reads the browser specs', () => {
  assert.ok(specs.length > 40, `found ${specs.length} specs`)
})
