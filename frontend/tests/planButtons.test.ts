// What each plan button on Plan and billing does (src/lib/planButtons.ts, Prompt 9, Issue 2): it works,
// or it is visibly disabled with a short, honest reason, and it switches on by itself once payments exist.
//
// Run: npm test

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  PACK_UNAVAILABLE_REASON,
  landingPaymentsNote,
  landingPlanLink,
  packButton,
  planButton,
  unavailableReason,
} from '../src/lib/planButtons.ts'

const NONE = { card: false, transfer: false }
const CARD = { card: true, transfer: false }
const TRANSFER = { card: false, transfer: true }
const BOTH = { card: true, transfer: true }

test('the plan the shop is on is always "Your plan"', () => {
  for (const p of [NONE, CARD, TRANSFER, BOTH]) {
    assert.deepEqual(planButton('FREE', 'FREE', p), { kind: 'current' })
    assert.deepEqual(planButton('PRO', 'PRO', p), { kind: 'current' })
  }
})

test('with no payments set up, every paid plan is disabled with a reason, never silently dead', () => {
  assert.deepEqual(planButton('PRO', 'FREE', NONE), { kind: 'unavailable', reason: 'Pro upgrade will be available soon. Payments are not set up yet.' })
  assert.deepEqual(planButton('BUSINESS', 'FREE', NONE), { kind: 'unavailable', reason: 'Business upgrade will be available soon. Payments are not set up yet.' })
  assert.deepEqual(planButton('BUSINESS', 'PRO', NONE), { kind: 'unavailable', reason: unavailableReason('BUSINESS') })
})

test('the buttons switch on by themselves once payments are set up', () => {
  assert.deepEqual(planButton('PRO', 'FREE', CARD), { kind: 'card' })
  assert.deepEqual(planButton('BUSINESS', 'FREE', CARD), { kind: 'card' })
  assert.deepEqual(planButton('PRO', 'FREE', TRANSFER), { kind: 'transfer' })
  // Card wins when both exist; transfer only sells Pro.
  assert.deepEqual(planButton('PRO', 'FREE', BOTH), { kind: 'card' })
  assert.equal(planButton('BUSINESS', 'FREE', TRANSFER).kind, 'unavailable')
})

test('moving between paid plans goes through the card subscription, or says why not', () => {
  assert.deepEqual(planButton('BUSINESS', 'PRO', CARD), { kind: 'change-subscription' })
  assert.deepEqual(planButton('PRO', 'BUSINESS', CARD), { kind: 'change-subscription' })
  assert.equal(planButton('BUSINESS', 'PRO', TRANSFER).kind, 'unavailable')
})

test('Free has no button when the shop is on a paid plan', () => {
  assert.deepEqual(planButton('FREE', 'PRO', CARD), { kind: 'none' })
  assert.deepEqual(planButton('FREE', 'BUSINESS', NONE), { kind: 'none' })
})

test('AI packs are card only and otherwise give their reason', () => {
  assert.deepEqual(packButton(CARD), { enabled: true })
  assert.deepEqual(packButton(TRANSFER), { enabled: false, reason: PACK_UNAVAILABLE_REASON })
  assert.deepEqual(packButton(NONE), { enabled: false, reason: PACK_UNAVAILABLE_REASON })
})

test('the landing page only names Stripe when card payments really exist', () => {
  assert.match(landingPaymentsNote(CARD), /Stripe/)
  assert.doesNotMatch(landingPaymentsNote(NONE), /Stripe/)
  assert.doesNotMatch(landingPaymentsNote(TRANSFER), /Stripe/)
  assert.match(landingPaymentsNote(NONE), /not on sale yet/)
  assert.match(landingPaymentsNote(TRANSFER), /transfer/)
})

test('a signed-in owner goes to their own plans, everyone else to sign-up', () => {
  assert.equal(landingPlanLink(true, false), '/admin/billing')
  assert.equal(landingPlanLink(false, true), '/register')
  assert.equal(landingPlanLink(false, false), null)
})

test('no reason text uses an em dash', () => {
  const texts = [unavailableReason('PRO'), unavailableReason('BUSINESS'), PACK_UNAVAILABLE_REASON, landingPaymentsNote(NONE), landingPaymentsNote(CARD), landingPaymentsNote(TRANSFER)]
  for (const t of texts) assert.ok(!t.includes(String.fromCharCode(0x2014)), t)
})
