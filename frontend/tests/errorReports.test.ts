// Which browser errors are worth telling ZYRO about (src/lib/errorReports.ts).
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const source = fs.readFileSync(new URL('../src/lib/errorReports.ts', import.meta.url), 'utf8')

test('a report names the kind of page, never its address', () => {
  assert.match(source, /findRoute\(window\.location\.pathname\)\?\.entry\.path/)
  assert.doesNotMatch(source, /location\.(href|search)/)
})
