// The web container's nginx config (nginx/default.conf.template): the access log must never record a
// query string or a referer, because a password-reset link carries its token in the query string and
// the reset page's asset requests carry that URL as their referer (audit 2026-11). Checked live once
// with the repository's templates in a local nginx container: no token in the log after the fix.
//
// Run: npm test
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const conf = readFileSync(new URL('../nginx/default.conf.template', import.meta.url), 'utf8').replace(/#.*$/gm, '')

describe('the web access log', () => {
  it('uses the query-free format for the whole server', () => {
    assert.match(conf, /server\s*\{[\s\S]*access_log\s+\S+\s+zyro_noquery\s*;/)
  })

  it('the format records the path only: no full request line, query, arguments or referer', () => {
    const format = /log_format\s+zyro_noquery\s+'([^']*)'/.exec(conf)?.[1]
    assert.ok(format, 'zyro_noquery format exists')
    for (const leaky of ['$request ', '$request"', '$request_uri', '$args', '$query_string', '$http_referer', '$arg_']) {
      assert.ok(!format.includes(leaky), `format must not log ${leaky.trim()}`)
    }
    assert.match(conf, /map\s+\$request_uri\s+\$zyro_path/)
  })

  it('leaves the token out of an order tracking address', () => {
    const rules = [.../map\s+\$request_uri\s+\$zyro_path\s*\{([^}]*)\}/.exec(conf)![1].matchAll(/"~(\^[^"]+)"\s+"?([^";]+)"?;/g)]
    // nginx takes the first regular expression that matches, so the tracking rule has to come first.
    const logged = (uri: string) => {
      const rule = rules.find((r) => new RegExp(r[1]).test(uri))!
      const groups = new RegExp(rule[1]).exec(uri)!.groups!
      return rule[2].replace(/\$(\w+)/g, (_, name: string) => groups[name])
    }
    assert.equal(logged('/track/abc123?x=1'), '/track/-')
    assert.equal(logged('/api/v1/track/abc123/returns'), '/api/v1/track/-')
    assert.equal(logged('/shop?q=1'), '/shop')
  })

  it('no location turns the default (query-logging) format back on', () => {
    for (const m of conf.matchAll(/access_log\s+([^;]+);/g)) {
      const value = m[1].trim()
      assert.ok(value === 'off' || value.endsWith('zyro_noquery'), `access_log ${value}`)
    }
  })
})

// Store Themes: the owner's Theme Studio frames the real storefront on the same site, so framing is
// allowed from the same origin and from nowhere else (clickjacking stays blocked for other sites).
describe('framing', () => {
  const headers = readFileSync(new URL('../nginx/security-headers.inc.template', import.meta.url), 'utf8').replace(/#.*$/gm, '')
  it('same origin only, in both the old header and the CSP', () => {
    assert.match(headers, /X-Frame-Options "SAMEORIGIN"/)
    assert.match(headers, /frame-ancestors 'self'[;"]/)
    assert.doesNotMatch(headers, /frame-ancestors[^;"]*(\*|https?:)/)
  })
})
