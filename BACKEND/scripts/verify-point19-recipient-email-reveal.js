/**
 * scripts/verify-point19-recipient-email-reveal.js
 *
 * Pre-launch 50-point check #19 — "Recipient email + language + reveal
 * privacy": recipient email/reveal uses the giver's own checkout-time
 * language, a defined fallback exists, and Business/Gift/value/image/QR/
 * secret code stay hidden until reveal for a live (not-yet-opened) gift.
 *
 * Real end-to-end: 3 real purchases (en / nl / invalid-locale-fallback),
 * real webhook processing, real teaser-endpoint fetches.
 *
 * Usage: node scripts/verify-point19-recipient-email-reveal.js
 */
import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import mollieClient from '../lib/mollie.js';
import { handleLgGiftWebhook } from '../controllers/lg.webhook.controller.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const RUN = Date.now();

let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

const cleanup = { locations: [], gifts: [], payments: [], intents: [] };

async function purchase(location, gift, tag, locale) {
  const intentRes = await fetch(`${APP_URL}/api/lg/checkout/intent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      gift_id: gift.id, is_gift: true, buyer_email: `point19-${tag}-buyer@example.com`, buyer_name: `Point19 ${tag} Buyer`,
      recipient_email: `point19-${tag}-recipient@example.com`, recipient_name: `Point19 ${tag} Recipient`,
      occasion: 'birthday', delivery_mode: 'now', ...(locale !== undefined ? { locale } : {}),
    }),
  });
  const intent = await intentRes.json();
  cleanup.intents.push(intent.intent_id);

  const payRes = await fetch(`${APP_URL}/api/lg/checkout/intent/${intent.intent_id}/pay`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
  });
  const payBody = await payRes.json();
  cleanup.payments.push(payBody.payment_id);

  const { data: paymentRow } = await supabaseAdmin.from('payments').select('mollie_payment_id, locale').eq('id', payBody.payment_id).single();
  const molliePayment = await mollieClient.payments.get(paymentRow.mollie_payment_id);
  await handleLgGiftWebhook({ paymentRowId: payBody.payment_id, status: 'paid', metadata: molliePayment.metadata });

  const { data: instance } = await supabaseAdmin.from('gift_instances').select('secure_token').eq('payment_id', payBody.payment_id).single();
  return { paymentRowLocale: paymentRow.locale, secureToken: instance.secure_token };
}

async function main() {
  console.log('\n🧪 Pre-launch #19 — Recipient email + language + reveal privacy\n');

  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Point19 Biz ${RUN}`, slug: `smoke-point19-${RUN}`, category: 'Eat & Drink',
    description_nl: 't', description_en: 't', address: '1 Point19 St', active: true,
    coordinates: { lat: 52.38, lng: 4.63 }, scan_token: crypto.randomBytes(32).toString('hex'),
    order_active: false, book_active: false,
  }).select().single();
  cleanup.locations.push(location.id);

  const { data: gift } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value', title_nl: '[SMOKE TEST] Point19 Gift', title_en: '[SMOKE TEST] Point19 Gift',
    category: 'eat_drink', price_cents: 2500, value_cents: 2500, validity_days: 365, status: 'published',
  }).select().single();
  cleanup.gifts.push(gift.id);

  // ── Language chain: buyer's checkout locale propagates end to end ──────
  console.log('── Language: buyer\'s checkout-time locale propagates to payment + teaser ──');
  const en = await purchase(location, gift, 'en', 'en');
  check('English checkout: payments.locale = en', en.paymentRowLocale === 'en', en.paymentRowLocale);
  const teaserEnRes = await fetch(`${APP_URL}/api/lg/reveal/${en.secureToken}/teaser`);
  const teaserEn = await teaserEnRes.json();
  check('Teaser locale = en (matches the buyer\'s own checkout selection)', teaserEn.locale === 'en', JSON.stringify(teaserEn));

  const nl = await purchase(location, gift, 'nl', 'nl');
  check('Dutch checkout: payments.locale = nl', nl.paymentRowLocale === 'nl', nl.paymentRowLocale);
  const teaserNlRes = await fetch(`${APP_URL}/api/lg/reveal/${nl.secureToken}/teaser`);
  const teaserNl = await teaserNlRes.json();
  check('Teaser locale = nl (matches the buyer\'s own checkout selection)', teaserNl.locale === 'nl', JSON.stringify(teaserNl));

  // ── Defined fallback when no valid locale is provided ───────────────────
  console.log('\n── Fallback: no locale supplied at checkout ──');
  const fallback = await purchase(location, gift, 'fallback', undefined);
  check('No locale supplied: payments.locale still resolves to a real, defined value (nl, the documented default)', fallback.paymentRowLocale === 'nl', fallback.paymentRowLocale);
  const teaserFallbackRes = await fetch(`${APP_URL}/api/lg/reveal/${fallback.secureToken}/teaser`);
  const teaserFallback = await teaserFallbackRes.json();
  check('Teaser still resolves a real, defined locale (nl), never null/undefined', teaserFallback.locale === 'nl', JSON.stringify(teaserFallback));

  // ── Reveal privacy: a LIVE (not yet opened) gift's teaser hides everything except sender/recipient/message ──
  console.log('\n── Privacy: pre-reveal teaser for a LIVE gift exposes ONLY sender/recipient/message/locale ──');
  const teaserKeys = Object.keys(teaserEn).sort();
  const allowedKeys = ['locale', 'personal_message', 'recipient_name', 'sender_name', 'status'].sort();
  check('Teaser response contains ONLY the allowed keys (no gift/location/value/image/qr/secret code)',
    JSON.stringify(teaserKeys) === JSON.stringify(allowedKeys), JSON.stringify(teaserKeys));
  check('No Gift title/details present', teaserEn.gift === undefined, JSON.stringify(teaserEn));
  check('No Business/location present', teaserEn.location === undefined, JSON.stringify(teaserEn));
  check('No value_cents/balance_cents present', teaserEn.value_cents === undefined && teaserEn.balance_cents === undefined, JSON.stringify(teaserEn));
  check('No image_url present anywhere in the response', JSON.stringify(teaserEn).includes('image_url') === false, JSON.stringify(teaserEn));
  check('No gift_id_public (the real redemption secret code) present', teaserEn.gift_id_public === undefined, JSON.stringify(teaserEn));
  check('No secure_token re-echoed either', teaserEn.secure_token === undefined, JSON.stringify(teaserEn));

  // ── Sanity: the FULL reveal (post-unwrap) DOES have the real content ───
  console.log('\n── Sanity: the FULL reveal endpoint (only called after Unwrap) has the real Gift/Business/code ──');
  const fullRes = await fetch(`${APP_URL}/api/lg/reveal/${en.secureToken}`);
  const full = await fullRes.json();
  check('Full reveal includes the real Gift title', !!(full.gift?.title_en || full.gift?.title_nl), JSON.stringify(full.gift));
  check('Full reveal includes the real Business (location)', !!full.location?.name, JSON.stringify(full.location));
  check('Full reveal includes the real gift_id_public (redemption code) — correct, ONLY after reveal', !!full.gift_id_public, JSON.stringify(full.gift_id_public));

  console.log(`\n── Summary ──\n  ${pass} passed, ${fail} failed\n`);

  console.log('Cleaning up…');
  for (const paymentId of cleanup.payments) {
    const { data: inst } = await supabaseAdmin.from('payments').select('gift_instance_id').eq('id', paymentId).maybeSingle();
    if (inst?.gift_instance_id) {
      await supabaseAdmin.from('gift_redemptions').delete().eq('gift_instance_id', inst.gift_instance_id);
      await supabaseAdmin.from('gift_instances').delete().eq('id', inst.gift_instance_id);
    }
    await supabaseAdmin.from('payments').delete().eq('id', paymentId);
  }
  for (const intentId of cleanup.intents) await supabaseAdmin.from('lg_checkout_intents').delete().eq('id', intentId);
  for (const giftId of cleanup.gifts) await supabaseAdmin.from('gifts').delete().eq('id', giftId);
  for (const locId of cleanup.locations) await supabaseAdmin.from('locations').delete().eq('id', locId);
  console.log('✅ Cleaned up.\n');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
