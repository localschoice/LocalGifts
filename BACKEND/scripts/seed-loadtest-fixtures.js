/**
 * scripts/seed-loadtest-fixtures.js
 *
 * Client-requested load test (50/100/250/500 concurrent users) against the
 * real production backend (https://locals-choice-backend.vercel.app) and
 * its real production Supabase DB. Seeds the minimum real fixtures needed
 * to safely exercise QR-check (read-only, reusable across every tier) and
 * a small controlled batch of REAL redemptions (mutating, one gift
 * instance per redemption attempt) — all tagged [SMOKE TEST] LoadTest for
 * cleanup afterward, same convention this project uses throughout.
 *
 * Usage: node scripts/seed-loadtest-fixtures.js
 * Writes fixture ids to scripts/.loadtest-fixtures.json for the k6 scripts
 * and the cleanup script to read back.
 */
import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import supabaseAdmin from '../config/supabaseAdmin.js';

const RUN = Date.now();
const REDEEM_BATCH_SIZE = 30;

async function main() {
  console.log('🌱 Seeding load-test fixtures against the real production DB...\n');

  const scanToken = crypto.randomBytes(32).toString('hex');
  const { data: location, error: locErr } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] LoadTest Biz ${RUN}`, slug: `smoke-loadtest-${RUN}`, category: 'Eat & Drink',
    description_nl: 'Load test fixture', description_en: 'Load test fixture', address: '1 Load Test St',
    active: true, scan_token: scanToken, order_active: false, book_active: false,
  }).select().single();
  if (locErr) throw new Error(`location: ${locErr.message}`);

  const { data: gift, error: giftErr } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value', title_nl: '[SMOKE TEST] LoadTest Gift', title_en: '[SMOKE TEST] LoadTest Gift',
    category: 'eat_drink', price_cents: 2500, value_cents: 2500, status: 'published',
  }).select().single();
  if (giftErr) throw new Error(`gift: ${giftErr.message}`);

  // One reusable, read-only "check" fixture — hit by every concurrency tier.
  const checkGiftIdPublic = crypto.randomBytes(9).toString('base64url').slice(0, 12);
  const { error: checkInstErr } = await supabaseAdmin.from('gift_instances').insert({
    gift_id_public: checkGiftIdPublic, secure_token: crypto.randomBytes(32).toString('hex'),
    gift_template_id: gift.id, location_id: location.id, type: 'value',
    buyer_email: `loadtest+check-${RUN}@example.com`, is_gift: false,
    value_cents: 2500, balance_cents: 2500, price_paid_cents: 2500,
    status: 'delivered', delivered_at: new Date().toISOString(),
  });
  if (checkInstErr) throw new Error(`check instance: ${checkInstErr.message}`);

  // A small batch of DISTINCT, single-use gift instances for a real,
  // controlled redemption throughput sample (each can only be redeemed
  // once — see this file's own header comment on why this is scoped
  // smaller than the read-only tests).
  const redeemTargets = [];
  for (let i = 0; i < REDEEM_BATCH_SIZE; i++) {
    const giftIdPublic = crypto.randomBytes(9).toString('base64url').slice(0, 12);
    const { error } = await supabaseAdmin.from('gift_instances').insert({
      gift_id_public: giftIdPublic, secure_token: crypto.randomBytes(32).toString('hex'),
      gift_template_id: gift.id, location_id: location.id, type: 'value',
      buyer_email: `loadtest+redeem-${RUN}-${i}@example.com`, is_gift: false,
      value_cents: 2500, balance_cents: 2500, price_paid_cents: 2500,
      status: 'delivered', delivered_at: new Date().toISOString(),
    });
    if (error) throw new Error(`redeem instance ${i}: ${error.message}`);
    redeemTargets.push(giftIdPublic);
  }

  // A real, existing PUBLISHED gift (not a fixture) to point checkout-intent
  // load at — creating an intent is non-destructive (one lg_checkout_intents
  // row, no payment, no effect on the gift itself).
  const { data: realGift } = await supabaseAdmin
    .from('gifts').select('id').eq('status', 'published').limit(1).maybeSingle();

  const fixtures = {
    runId: RUN,
    locationId: location.id,
    giftTemplateId: gift.id,
    scanToken,
    checkGiftIdPublic,
    redeemTargets,
    checkoutGiftId: realGift?.id ?? gift.id,
  };
  fs.writeFileSync(new URL('./.loadtest-fixtures.json', import.meta.url), JSON.stringify(fixtures, null, 2));
  console.log('✅ Fixtures written to scripts/.loadtest-fixtures.json');
  console.log(fixtures);
}

main().catch((err) => { console.error('❌', err); process.exit(1); });
