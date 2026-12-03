// What the platform admin's code boxes accept (src/lib/twoFactorCode.ts).
//
// Run: npm test
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { cleanAppCode, cleanRecoveryCode } from '../src/lib/twoFactorCode.ts'

describe('cleanAppCode', () => {
  it('keeps the digits, at most six, so a pasted code with a space works', () => {
    assert.equal(cleanAppCode('123 456'), '123456')
    assert.equal(cleanAppCode('12-34-56-78'), '123456')
    assert.equal(cleanAppCode('abc'), '')
  })
})

describe('cleanRecoveryCode', () => {
  it('matches the server: any case, with or without the dash', () => {
    assert.equal(cleanRecoveryCode('abcde-fghjk'), 'ABCDEFGHJK')
    assert.equal(cleanRecoveryCode(' ABCDE FGHJK '), 'ABCDEFGHJK')
  })
})
