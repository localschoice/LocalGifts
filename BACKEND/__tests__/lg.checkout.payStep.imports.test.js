/**
 * Regression (13 Nov 2026): the pay step and the payment-methods list threw ReferenceError in production because the
 * constants/paymentFees.js import was missing from controllers/lg.checkout.controller.js. Every payment failed with
 * "Payment initiation failed" from 11 Nov until the fix. These tests run the real handlers (Mollie and the database mocked),
 * so a missing import fails here instead of in production.
 */
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const listCalls = [];
mock.module(path.resolve(here, '../lib/mollie.js'), {
  defaultExport: {
    methods: { list: async (q) => { listCalls.push(q); return [{ id: 'ideal', description: 'iDEAL', image: {} }, { id: 'creditcard', description: 'Card', image: {} }]; } },
    payments: { create: async () => { throw new Error('must not be called in this test'); }, get: async () => ({}) },
  },
});
const chain = () => { const b = { select: () => b, eq: () => b, in: () => b, is: () => b, order: () => b, limit: () => b, maybeSingle: async () => ({ data: null, error: null }), single: async () => ({ data: null, error: null }), then: (r) => Promise.resolve({ data: [], error: null }).then(r) }; return b; };
mock.module(path.resolve(here, '../config/supabaseAdmin.js'), { defaultExport: { from: () => chain(), rpc: async () => ({ data: null, error: null }) } });

const ctrl = await import('../controllers/lg.checkout.controller.js');
const { LG_COVERED_PAYMENT_FEE_CENTS } = await import('../constants/paymentFees.js');

function fakeRes() {
  const r = { statusCode: 200, body: undefined, status(c) { r.statusCode = c; return r; }, json(b) { r.body = b; return r; } };
  return r;
}

test('payment-methods: lists Mollie methods with their fee and the LocalGifts-covered amount (no ReferenceError)', async () => {
  const res = fakeRes();
  await ctrl.getCheckoutPaymentMethods({ query: {}, headers: {} }, res);
  assert.equal(res.statusCode, 200);
  // Client decision 8 Dec 2026: Gift purchases offer only iDEAL and Apple Pay (cards are filtered out).
  assert.deepEqual(res.body.methods.map((m) => m.id), ['ideal']);
  assert.equal(listCalls[0].includeWallets, 'applepay', 'Apple Pay is asked for explicitly');
  assert.ok(res.body.methods.every((m) => m.fee != null), 'fee attached from PAYMENT_METHOD_FEES');
  assert.equal(res.body.lg_covered_fee_cents, LG_COVERED_PAYMENT_FEE_CENTS);
});

test('pay step: every helper the controller calls is defined (static check of the module source)', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(path.resolve(here, '../controllers/lg.checkout.controller.js'), 'utf8');
  for (const name of ['computePaymentSurchargeCents', 'PAYMENT_METHOD_FEES', 'LG_COVERED_PAYMENT_FEE_CENTS']) {
    assert.match(src, new RegExp(`import \\{[^}]*\\b${name}\\b[^}]*\\} from '../constants/paymentFees.js'`), `${name} imported`);
  }
});
