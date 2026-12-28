import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'

// Every browser spec must be told where to send its requests: WEB and API_ROOT, read through
// requiredAddress (e2e/addresses.mjs), which stops the spec when one is missing. There is no default
// address, so a spec never touches the local servers on 5000 and 5173 by accident (28 Dec 2026: one
// spec created a test shop in the owner's local database because its ports were written in).
const DIR = new URL('../e2e/', import.meta.url)
const specs = readdirSync(DIR).filter((f) => f.endsWith('.mjs'))

test('no browser spec has the local ports 5000 or 5173 in its code, not even as a default', () => {
  const bad: string[] = []
  for (const f of specs) {
    readFileSync(new URL(f, DIR), 'utf8').split('\n').forEach((line, i) => {
      if (/^\s*(\/\/|\*)/.test(line)) return // comments
      if (/(localhost|127\.0\.0\.1):(5000|5173)\b/.test(line)) bad.push(`${f}:${i + 1}`)
    })
  }
  assert.deepEqual(bad, [], `local ports in the code: ${bad.length}\n${bad.join('\n')}`)
})

test('the specs read WEB and API_ROOT through requiredAddress, imported from addresses.mjs', () => {
  const using = specs.filter((f) => /requiredAddress\('(WEB|API_ROOT)'\)/.test(readFileSync(new URL(f, DIR), 'utf8')))
  const notImported = using.filter((f) => !readFileSync(new URL(f, DIR), 'utf8').includes("import { requiredAddress } from './addresses.mjs'"))
  assert.deepEqual(notImported, [])
  assert.ok(using.length > 40, `${using.length} specs use requiredAddress`)
})

test('requiredAddress stops with a clear message when the address is not given, and passes it on when it is', async () => {
  const { requiredAddress } = await import(new URL('../e2e/addresses.mjs', import.meta.url).href)
  const saved = { WEB: process.env.WEB, API_ROOT: process.env.API_ROOT }
  try {
    delete process.env.WEB
    delete process.env.API_ROOT
    assert.throws(() => requiredAddress('WEB'), /WEB is not set\. Give the address of the web app this spec should test, for example WEB=http:\/\/localhost:5174/)
    assert.throws(() => requiredAddress('API_ROOT'), /API_ROOT is not set\. Give the address of the API this spec should use, for example API_ROOT=http:\/\/localhost:5001/)
    process.env.WEB = 'http://localhost:5174'
    process.env.API_ROOT = 'http://localhost:5001'
    assert.equal(requiredAddress('WEB'), 'http://localhost:5174')
    assert.equal(requiredAddress('API_ROOT'), 'http://localhost:5001')
  } finally {
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
})

test('the check reads the browser specs', () => {
  assert.ok(specs.length > 40, `found ${specs.length} specs`)
})
