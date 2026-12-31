// The visitor's theme (src/lib/theme.ts and public/theme-init.js): dark by default, a saved choice
// honoured, System following the device, storage that throws treated as nothing saved, light offered
// only on the dashboard and the register, and the before-paint script agreeing with the app throughout.
//
// Run: npm test
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { offersLight, parsePreference, readPreference, resolveTheme, THEME_COLOR, THEME_STORAGE_KEY, writePreference } from '../src/lib/theme.ts'

const memory = (initial?: string) => {
  const data = new Map<string, string>(initial === undefined ? [] : [[THEME_STORAGE_KEY, initial]])
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data }
}
const broken = { getItem: () => { throw new Error('SecurityError') }, setItem: () => { throw new Error('QuotaExceededError') } }

describe('the choice', () => {
  it('is dark when nothing, or nothing valid, is saved', () => {
    for (const v of [null, undefined, '', 'blue', 'DARK', 42]) assert.equal(parsePreference(v), 'dark', String(v))
  })
  it('honours a saved dark, light or system', () => {
    for (const v of ['dark', 'light', 'system'] as const) assert.equal(parsePreference(v), v)
  })
  it('System follows the device; Dark and Light ignore it', () => {
    assert.equal(resolveTheme('system', true), 'light')
    assert.equal(resolveTheme('system', false), 'dark')
    assert.equal(resolveTheme('dark', true), 'dark')
    assert.equal(resolveTheme('light', false), 'light')
  })
})

describe('where light is offered', () => {
  it('on the dashboard and the register', () => {
    for (const p of ['/admin', '/admin/', '/admin/orders/abc', '/pos', '/pos/sales']) assert.equal(offersLight(p), true, p)
  })
  it('nowhere a visitor or shopper goes', () => {
    for (const p of ['/', '/login', '/pos/login', '/pos/login/', '/shop', '/store/abc', '/store/abc/admin', '/administer', '/position', '/track/x']) assert.equal(offersLight(p), false, p)
  })
})

describe('storage', () => {
  it('reads and writes the saved choice', () => {
    const s = memory()
    assert.equal(writePreference(() => s, 'light'), true)
    assert.equal(s.data.get(THEME_STORAGE_KEY), 'light')
    assert.equal(readPreference(() => s), 'light')
  })
  it('storage that throws (a private window, blocked site data) is the default, never an error', () => {
    assert.equal(readPreference(() => broken), 'dark')
    assert.equal(writePreference(() => broken, 'light'), false)
    assert.equal(readPreference(() => { throw new Error('no localStorage') }), 'dark')
    assert.equal(writePreference(() => null, 'light'), false)
  })
})

// public/theme-init.js, run as the browser would run it, with a stand-in page.
function runInit(storage: { getItem: (k: string) => string | null } | null, deviceLight: boolean | 'throws', pathname: string) {
  const attrs: Record<string, string> = {}
  const meta: Record<string, string> = { content: '#030407' }
  const root = { setAttribute: (k: string, v: string) => void (attrs[k] = v), style: {} as Record<string, string> }
  const window = {
    location: { pathname },
    get localStorage() {
      if (!storage) throw new Error('SecurityError')
      return storage
    },
    matchMedia: () => {
      if (deviceLight === 'throws') throw new Error('no matchMedia')
      return { matches: deviceLight }
    },
  }
  const document = { documentElement: root, querySelector: () => ({ setAttribute: (k: string, v: string) => void (meta[k] = v) }) }
  runInNewContext(readFileSync(new URL('../public/theme-init.js', import.meta.url), 'utf8'), { window, document })
  return { theme: attrs['data-theme'], scheme: root.style.colorScheme, themeColor: meta.content }
}

describe('the before-paint script', () => {
  const cases: [string | undefined, boolean | 'throws'][] = [
    [undefined, false],
    [undefined, true],
    ['dark', true],
    ['light', false],
    ['system', true],
    ['system', false],
    ['system', 'throws'],
    ['nonsense', true],
  ]
  for (const [saved, device] of cases) {
    it(`saved ${saved ?? 'nothing'}, device ${device === true ? 'light' : device === false ? 'dark' : 'unknown'}: the same theme as the app`, () => {
      for (const path of ['/', '/login', '/pos/login', '/pos/login/', '/store/abc', '/administer', '/admin', '/admin/orders', '/pos', '/pos/sales']) {
        const expected = offersLight(path) ? resolveTheme(readPreference(() => memory(saved)), device === true) : 'dark'
        const got = runInit(memory(saved), device, path)
        assert.equal(got.theme, expected, path)
        assert.equal(got.scheme, expected, path)
        assert.equal(got.themeColor, THEME_COLOR[expected], path)
      }
    })
  }
  it('storage that throws gives the dark default, with no error', () => {
    assert.equal(runInit(null, true, '/admin').theme, 'dark')
  })
})
