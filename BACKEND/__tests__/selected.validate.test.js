// LocalGifts Selected · Haarlem 30: the client package's validation tests (tests/validate.test.mjs), run against the ported validator.
// Run: node --test __tests__/selected.validate.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { validate } from '../lib/selected/validate.js'

const records = JSON.parse(readFileSync(new URL('../lib/selected/haarlem30.nl.json', import.meta.url)))
const first = records[0]
const blank = { name: '', email: '', phone: '', callback: false, time: '', comment: '', later: false }

function response(record = first) {
  return {
    ...blank, kind: 'response', email: 'team+selected@example.test',
    ideas: record.proposals.map(({ key, gift: { name, text, note, slots } }) =>
      ({ key, discuss: false, gift: { name, text, note, priceCents: null, slots } }))
  }
}

function call() {
  return { ...blank, kind: 'callback', callback: true, phone: '+31 (0) 6 1234-5678', ideas: [] }
}

function reject(patch) {
  const request = structuredClone(response())
  patch(request, request.ideas[0], request.ideas[0].gift)
  assert.throws(() => validate(request, first), error => error.constructor === Error && !!error.message)
}

test('All 30 records accept their own proposals without modifying the input', () => {
  assert.equal(records.length, 30)
  for (const record of records) {
    const input = response(record)
    const snapshot = structuredClone(input)
    assert.deepEqual(validate(input, record), snapshot)
    assert.deepEqual(input, snapshot)
    assert.deepEqual(validate(call(), record), call())
  }
})

test('Callback-only excludes ideas, listing requests, email and general comments', () => {
  const c = { ...call(), time: '  Dinsdag   na 14.00 ', name: '  Anne   Marie  ' }
  assert.deepEqual(validate(c, first), { ...c, time: 'Dinsdag na 14.00', name: 'Anne Marie' })
  for (const patch of [{ callback: false }, { phone: '' }, { time: 'x'.repeat(91) }, { later: true },
    { ideas: response().ideas }, { email: 'team@example.test' }, { comment: 'hello' }]) {
    assert.throws(() => validate({ ...c, ...patch }, first))
  }
})

test('Phone opt-in, hidden channels and reply address are checked independently', () => {
  const input = { ...response(), callback: true, phone: '06 12345678', comment: ' na 13.00 ', email: '' }
  assert.equal(validate(input, first).comment, 'na 13.00')
  assert.equal(validate({ ...input, email: 'team@example.test' }, first).phone, input.phone)
  for (const phone of ['12345678', '+123456789012345', '(023) 123.4567']) {
    assert.equal(validate({ ...input, phone }, first).phone, phone)
  }
  for (const phone of ['', '1234567', '1234567890123456', '123+45678', '12345678x', '-'.repeat(20) + '12345678']) {
    assert.throws(() => validate({ ...input, phone }, first))
  }
  reject(r => { r.phone = '0612345678' })
  reject(r => { r.time = 'today' })
  for (const email of ['', 'team', '@example.test', 'a@@b.net', 'a b@example.test', 'x@y', 'x@a..b',
    '.team@local.test', 'a@-example.test', 'a@domain.test\r\nBcc: other@example.test']) {
    reject(r => { r.email = email })
  }
})

test('Each selected idea belongs to the invitation and is listed once', () => {
  const input = response()
  input.ideas = [{ key: first.proposals[1].key, discuss: true, gift: null }]
  assert.deepEqual(validate(input, first), input)
  assert.throws(() => validate(input, records.find(r => r.campaign.key !== first.campaign.key)))
  reject(r => { r.ideas = [] })
  reject(r => { r.ideas.push(r.ideas[0]) })
  reject(r => { r.ideas[1] = r.ideas[0] })
  reject((r, i) => { i.discuss = true })
  reject((r, i) => { i.gift = null })
  reject((r, i) => { i.discuss = 'false' })
})

test('Unknown or missing fields, wrong types and approval attempts fail at every level', () => {
  reject(r => { r.businessId = 12 })
  reject(r => { r.publishApproved = true })
  reject(r => { r.later = 1 })
  reject(r => { r.kind = 'published' })
  reject(r => { delete r.name })
  reject(r => { r.ideas = [null] })
  reject(r => { r.ideas = 'bad' })
  reject((r, i) => { i.id = 1 })
  reject((r, i, g) => { g.approved = true })
  reject((r, i, g) => { g.slots = [{ days: [], from: '', to: '', userId: 1 }] })
  for (const value of [null, 1, [], {}, false]) assert.throws(() => validate(value, first))
})

test('Prices are positive integer cents or open and text follows preview limits', () => {
  const input = response()
  for (const amount of [1, 1250, 999999999, null]) {
    input.ideas[0].gift.priceCents = amount
    assert.equal(validate(input, first).ideas[0].gift.priceCents, amount)
  }
  for (const amount of [0, -1, 1000000000, 4.5, '1250', undefined, Infinity, NaN, true]) {
    reject((r, i, g) => { g.priceCents = amount })
  }
  for (const key of ['name', 'text']) reject((r, i, g) => { g[key] = '  ' })
  for (const [k, max] of Object.entries({ name: 65, text: 210, note: 120 })) {
    reject((r, i, g) => { g[k] = 'x'.repeat(max + 1) })
  }
  reject(r => { r.name = 'x'.repeat(61) })
  reject(r => { r.comment = 'x'.repeat(301) })
  reject(r => { r.comment = 'invalid\u0000' })
  input.ideas[0].gift.text = '  Eerste  zin.\r\nTweede zin.  '
  assert.equal(validate(input, first).ideas[0].gift.text, 'Eerste zin.\nTweede zin.')
})

test('Separate days retain their exact hours, days-only and hours-only are valid', () => {
  const input = response()
  const tuesday = { days: ['Di'], from: '12:00', to: '14:00' }
  const wednesday = { days: ['Wo'], from: '16:00', to: '18:00' }
  const hoursOnly = { days: [], from: '00:00', to: '09:00' }
  const daysOnly = { days: ['Ma', 'Vr'], from: '', to: '' }
  const friday = { ...tuesday, days: ['Vr'] }
  input.ideas[0].gift.slots = [
    tuesday, wednesday, tuesday, { days: [], from: '', to: '' }, hoursOnly,
    { ...daysOnly, days: ['Vr', 'Ma'] }, daysOnly, friday
  ]
  const output = validate(input, first)
  assert.deepEqual(output.ideas[0].gift.slots, [tuesday, wednesday, hoursOnly, daysOnly, friday])
  assert.deepEqual(output.ideas[1].gift.slots, [])
})

test('Reject partial, malformed, equal, overnight and excess time rows', () => {
  for (const [from, to] of [['', '09:00'], ['09:00', ''], ['9:00', '13:00'], ['11:05', '11:05'],
    ['22:00', '01:00'], ['10:00', '24:00'], ['10:60', '11:00'], ['01:00', null]]) {
    reject((r, i, g) => { g.slots = [{ days: [], from, to }] })
  }
  reject((r, i, g) => { g.slots = [{ days: ['Fri'], from: '', to: '' }] })
  reject((r, i, g) => { g.slots = Array(31).fill({ days: [], from: '', to: '' }) })
})
