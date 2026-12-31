// The "Send feedback" form's rules (src/lib/feedback.ts): the same limits the API enforces, the page
// sent as a path only, and the inbox's labels and filters.
//
// Run: npm test
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { contactMessage, filterQuery, pagePathOf, ratingLabel, validateContact, validateFeedback, type ContactForm, type FeedbackForm } from '../src/lib/feedback.ts'

const ok: FeedbackForm = { rating: 4, type: 'idea', message: 'Please add bulk upload', contactEmail: '' }

describe('validateFeedback', () => {
  it('accepts a complete form, with or without an email', () => {
    assert.deepEqual(validateFeedback(ok), {})
    assert.deepEqual(validateFeedback({ ...ok, contactEmail: 'me@example.com' }), {})
  })

  it('needs a rating from 1 to 5 and a type', () => {
    assert.ok(validateFeedback({ ...ok, rating: 0 }).rating)
    assert.ok(validateFeedback({ ...ok, rating: 6 }).rating)
    assert.ok(validateFeedback({ ...ok, type: '' }).type)
  })

  it('counts the message after trimming, between 10 and 1000 characters', () => {
    assert.equal(validateFeedback({ ...ok, message: '1234567890' }).message, undefined)
    assert.match(validateFeedback({ ...ok, message: '   short   ' }).message ?? '', /at least 10 characters \(5 so far\)/)
    assert.equal(validateFeedback({ ...ok, message: 'x'.repeat(1000) }).message, undefined)
    assert.match(validateFeedback({ ...ok, message: 'x'.repeat(1001) }).message ?? '', /1000 characters/)
  })

  it('only checks the email when one is given', () => {
    assert.ok(validateFeedback({ ...ok, contactEmail: 'not an email' }).contactEmail)
    assert.equal(validateFeedback({ ...ok, contactEmail: '   ' }).contactEmail, undefined)
  })
})

describe('pagePathOf', () => {
  it('keeps the path and drops anything that could hold a token', () => {
    assert.equal(pagePathOf('/store/abc'), '/store/abc')
    assert.equal(pagePathOf('/reset-password?token=secret'), '/reset-password')
    assert.equal(pagePathOf('/admin#section'), '/admin')
    assert.equal(pagePathOf(''), '/')
    assert.equal(pagePathOf(`/${'a'.repeat(400)}`).length, 300)
  })
})

describe('inbox helpers', () => {
  it('labels the average rating', () => {
    assert.equal(ratingLabel(null), 'No ratings yet')
    assert.equal(ratingLabel(4.25), '4.3 / 5')
  })

  it('builds the filter query without empty values', () => {
    assert.equal(filterQuery({ type: 'bug', rating: undefined, q: '', status: 'new' }), '?type=bug&status=new')
    assert.equal(filterQuery({}), '')
    assert.equal(filterQuery({ q: 'a&b' }), '?q=a%26b')
  })
})

describe('the contact form', () => {
  const form: ContactForm = { about: 'question', shop: '', message: 'How do I change my plan?', email: 'me@example.com' }

  it('needs a message and an email to answer to', () => {
    assert.deepEqual(validateContact(form), {})
    assert.ok(validateContact({ ...form, message: 'help' }).message)
    assert.ok(validateContact({ ...form, email: ' ' }).email)
    assert.ok(validateContact({ ...form, email: null }).email)
  })

  it('a report names its shop, above the message, and fits what the server accepts', () => {
    assert.ok(validateContact({ ...form, about: 'report' }).shop)
    assert.equal(contactMessage({ ...form, about: 'report', shop: ' clay-cups ' }), 'Shop: clay-cups\n\nHow do I change my plan?')
    assert.ok(contactMessage({ ...form, about: 'report', shop: 's'.repeat(150), message: 'x'.repeat(800) }).length <= 1000)
  })
})
