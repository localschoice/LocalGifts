/**
 * Voucher Strategy 1.0, spec sections 3 and 9: the colour resolver, on the backend and on the frontend mirror.
 * Run: node --test __tests__/voucher.theme.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFile, writeFile, mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { resolveVoucherTheme, resolveVoucherStatus, normalizeGiftCode, formatGiftCode, validateReferenceValue, isReferenceValueVerified, GIFT_CODE_ALPHABET } from '../constants/voucher.js';
import { VALUE_GIFT_DENOMINATIONS_CENTS } from '../constants/localgifts.js';

// Every boundary named in spec section 3 (table + example line) and the section 9 matrix.
const ROWS = [
  [1, 'green'], [500, 'green'], [1000, 'green'], [1999, 'green'],
  [2000, 'blue'], [2499, 'blue'], [2500, 'blue'], [4499, 'blue'],
  [4500, 'yellow'], [4999, 'yellow'], [5000, 'yellow'], [6999, 'yellow'],
  [7000, 'burgundy'], [7400, 'burgundy'], [7499, 'burgundy'], [7500, 'burgundy'], [7900, 'burgundy'], [9499, 'burgundy'],
  [9500, 'ivory'], [9900, 'ivory'], [10000, 'ivory'], [12900, 'ivory'], [1000000, 'ivory'],
];

for (const [cents, theme] of ROWS) {
  test(`color(${cents}) = ${theme}`, () => assert.equal(resolveVoucherTheme(cents), theme));
}

test('the five Value presets: green / blue / yellow / burgundy / ivory', () => {
  assert.deepEqual(VALUE_GIFT_DENOMINATIONS_CENTS, [1000, 2500, 5000, 7500, 10000]);
  assert.deepEqual(VALUE_GIFT_DENOMINATIONS_CENTS.map(resolveVoucherTheme), ['green', 'blue', 'yellow', 'burgundy', 'ivory']);
});

test('Offer t.w.v. €79 sold for €59 is burgundy; €59 alone would have been yellow', () => {
  assert.equal(resolveVoucherTheme(7900), 'burgundy');
  assert.equal(resolveVoucherTheme(5900), 'yellow');
});

test('no colour is guessed for a missing or wrong amount', () => {
  for (const bad of [0, -1, 19.99, 2000.5, NaN, Infinity, '2000', null, undefined]) assert.equal(resolveVoucherTheme(bad), null, String(bad));
});

test('t.w.v. validation: missing, zero, fractional and below the sale price are refused', () => {
  for (const bad of [null, undefined, 0, -100, 19.5, NaN]) assert.ok(validateReferenceValue(bad, 5900));
  assert.ok(validateReferenceValue(5000, 5900));
  assert.equal(validateReferenceValue(5900, 5900), null);
  assert.equal(validateReferenceValue(7900, 5900), null);
});

test('an Offer counts as verified only with a stamp and a still-valid value', () => {
  const offer = { type: 'offer', reference_value_cents: 7900, price_cents: 5900, reference_value_verified_at: '2026-11-01T00:00:00Z' };
  assert.equal(isReferenceValueVerified(offer), true);
  assert.equal(isReferenceValueVerified({ ...offer, reference_value_verified_at: null }), false);
  assert.equal(isReferenceValueVerified({ ...offer, reference_value_cents: null }), false);
  assert.equal(isReferenceValueVerified({ ...offer, price_cents: 8000 }), false);
  assert.equal(isReferenceValueVerified({ ...offer, type: 'value' }), false);
});

const status = (instance, opts) => resolveVoucherStatus({ expires_at: null, refund_lock: null, ...instance }, opts);

test('status mapping onto the existing states', () => {
  for (const s of ['active', 'scheduled', 'delivered', 'delivery_failed']) assert.deepEqual(status({ status: s }), { status: 'ACTIVE', reason: null });
  assert.equal(status({ status: 'partially_redeemed' }).status, 'PARTIALLY_REDEEMED');
  assert.equal(status({ status: 'redeemed' }).status, 'REDEEMED');
  assert.equal(status({ status: 'expired' }).status, 'EXPIRED');
  assert.equal(status({ status: 'delivered', expires_at: '2020-01-01T00:00:00Z' }).status, 'EXPIRED');
  assert.equal(status({ status: 'refunded' }).status, 'REFUNDED');
  assert.deepEqual(status({ status: 'cancelled' }), { status: 'BLOCKED', reason: 'cancelled' });
  assert.deepEqual(status({ status: 'delivered' }, { adminBlocked: true }), { status: 'BLOCKED', reason: 'admin_blocked' });
  assert.deepEqual(status({ status: 'delivered', refund_lock: 'pending' }), { status: 'REFUND_PENDING', reason: null });
  assert.deepEqual(status({ status: 'partially_redeemed', refund_lock: 'failed' }), { status: 'BLOCKED', reason: 'refund_failed' });
});

test('Gift-code: normalisation ignores case, spaces and hyphens; refuses what cannot be a code', () => {
  assert.equal(normalizeGiftCode('abcd-2345'), 'ABCD2345');
  assert.equal(normalizeGiftCode(' ab cd 23 45 '), 'ABCD2345');
  assert.equal(normalizeGiftCode('ABCD234'), null);
  assert.equal(normalizeGiftCode('ABCD23450'), null);
  assert.equal(normalizeGiftCode('ABCD0123'), null, '0 and 1 are not in the alphabet');
  assert.equal(normalizeGiftCode(null), null);
  assert.equal(formatGiftCode('ABCD2345'), 'ABCD-2345');
  assert.equal(GIFT_CODE_ALPHABET.length, 32);
  assert.equal(new Set(GIFT_CODE_ALPHABET).size, 32);
  for (const ch of '01OI') assert.ok(!GIFT_CODE_ALPHABET.includes(ch));
});

// The frontend mirrors: three deployables, one rule. Copied to a temp .mjs so they load as plain ESM.
for (const relative of ['local-gifts/src/lib/voucher/theme.js', 'admin/src/lib/voucherTheme.js']) {
const mirror = fileURLToPath(new URL(`../../${relative}`, import.meta.url));
test(`${relative} resolves every row identically`, { skip: existsSync(mirror) ? false : `${relative} does not exist` }, async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'voucher-theme-'));
  const copy = path.join(dir, 'theme.mjs');
  await writeFile(copy, await readFile(mirror, 'utf8'));
  const front = await import(pathToFileURL(copy).href);
  const resolve = front.resolveVoucherTheme;
  assert.equal(typeof resolve, 'function', 'the mirror exports resolveVoucherTheme');
  for (const [cents, theme] of ROWS) assert.equal(resolve(cents), theme, String(cents));
  for (const bad of [0, -1, 19.99, NaN, '2000', null, undefined]) assert.equal(resolve(bad), null, String(bad));
});
}
