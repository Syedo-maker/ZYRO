import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// The walkthrough video toolkit (scripts/demo-videos) must be told which web app and API to film:
// no default on the usual local ports (5000 and 5173), so it never reaches the local servers by
// accident. Its offline steps (make-assets, assemble, check) need no address and keep working.
const DIR = fileURLToPath(new URL('../../scripts/', import.meta.url))
const LIB = new URL('../../scripts/demo-videos/lib.mjs', import.meta.url).href

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = `${dir}/${name}`
    if (statSync(p).isDirectory()) return name === 'output' || name === 'node_modules' ? [] : files(p)
    return /\.(mjs|js|cjs|ts)$/.test(name) ? [p] : []
  })
}

test('no script in scripts/ has a default address on port 5000 or 5173', () => {
  const bad: string[] = []
  for (const f of files(DIR)) {
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      if (/^\s*(\/\/|\*)/.test(line)) return
      if (/(\?\?|\|\|)\s*["'`]https?:\/\/(localhost|127\.0\.0\.1):(5000|5173)\b/.test(line)) bad.push(`${f.slice(DIR.length)}:${i + 1}`)
    })
  }
  assert.deepEqual(bad, [])
})

function runLib(env: Record<string, string>) {
  const clean = { ...process.env }
  delete clean.DEMO_WEB
  delete clean.DEMO_API
  const code = `const m = await import(${JSON.stringify(LIB)}); try { m.requireDemoAddresses(); console.log('NO STOP') } catch (e) { console.log(e.message) }`
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...clean, ...env }, encoding: 'utf8', timeout: 60000 })
  return `${r.stdout}${r.stderr}`
}

test('filming without DEMO_WEB and DEMO_API stops with a clear message; loading the toolkit still works', () => {
  const said = runLib({})
  assert.match(said, /DEMO_WEB and DEMO_API are not set\./)
  assert.match(said, /DEMO_WEB=http:\/\/localhost:<the web app's port> DEMO_API=http:\/\/localhost:<the API's port>\/api\/v1/)
  assert.doesNotMatch(said, /NO STOP/)
})

test('filming with only one of them names the missing one', () => {
  assert.match(runLib({ DEMO_WEB: 'http://localhost:5174' }), /DEMO_API is not set\./)
  assert.match(runLib({ DEMO_API: 'http://localhost:5001/api/v1' }), /DEMO_WEB is not set\./)
})

test('filming with both given goes ahead', () => {
  assert.match(runLib({ DEMO_WEB: 'http://localhost:5174', DEMO_API: 'http://localhost:5001/api/v1' }), /NO STOP/)
})
