/**
 * LocalGifts pricing - client brief "Universal Purchase Flow" (23 Nov 2026), replacing the 22 Oct rule: Gift price + Gift Service EUR 1.99 on
 * EVERY purchase (for yourself or for someone else, with or without Gift Reveal) + optional "Gift Service - Video" EUR 0.99, only with a
 * real video. Run: node --test __tests__/lg.checkout.fees.test.js
 */
import 'dotenv/config'; // the checkout service imports the supabase client at module load
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveCheckoutFees, resolveGiftChargeAmountCents } from '../services/lg.checkout.service.js';
import { LG_GIFT_SERVICE_FEE_CENTS, LG_VIDEO_FEE_CENTS } from '../constants/localgifts.js';

const total = (gift, opts) => {
  const fees = resolveCheckoutFees(opts);
  return resolveGiftChargeAmountCents(gift, null) + fees.serviceFeeCents + fees.videoFeeCents;
};

test('the fee constants: Gift Service EUR 1.99, video EUR 0.99', () => {
  assert.equal(LG_GIFT_SERVICE_FEE_CENTS, 199);
  assert.equal(LG_VIDEO_FEE_CENTS, 99);
});

test('the brief table: without Reveal / guided / self = 1.99; personalisation with video = 2.98', () => {
  const fees = (v) => { const f = resolveCheckoutFees({ videoMessageUrl: v }); return f.serviceFeeCents + f.videoFeeCents; };
  assert.equal(fees(null), 199);
  assert.equal(fees('https://x/v.mp4'), 298);
});

test('the brief example: a EUR 100 Gift = EUR 101.99 payable before video', () => {
  assert.equal(total({ price_cents: 10000, is_flexible_value: false }, { videoMessageUrl: null }), 10199);
});

test('the Gift Service is the same EUR 1.99 whatever the gift costs and whoever it is for', () => {
  for (const price_cents of [100, 2500, 5000, 20000]) {
    for (const isGift of [true, false]) {
      assert.equal(resolveCheckoutFees({ isGift, videoMessageUrl: null }).serviceFeeCents, 199);
      assert.equal(total({ price_cents, is_flexible_value: false }, { isGift, videoMessageUrl: null }), price_cents + 199);
    }
  }
});

test('a purchase for yourself now pays the Gift Service too, and the video fee when it has a real video', () => {
  const fees = resolveCheckoutFees({ isGift: false, videoMessageUrl: 'https://x/v.mp4' });
  assert.equal(fees.serviceFeeCents, 199);
  assert.equal(fees.videoFeeCents, 99);
});

test('a video fee is only charged when a video is actually attached (removing it removes the fee)', () => {
  assert.equal(resolveCheckoutFees({ videoMessageUrl: '' }).videoFeeCents, 0);
  assert.equal(resolveCheckoutFees({ videoMessageUrl: null }).videoFeeCents, 0);
  assert.equal(resolveCheckoutFees({ videoMessageUrl: 'https://x/v.mp4' }).videoFeeCents, 99);
});
