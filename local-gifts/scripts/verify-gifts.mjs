/**
 * scripts/verify-gifts.mjs — TASK 11 real end-to-end verification.
 *
 * Mirrors this app's own src/lib/giftPayload.js field-mapping logic (can't
 * import it directly — it uses the `@/` path alias, which only resolves
 * inside Next's own build, not a plain Node script) to build the EXACT
 * payload shapes the real wizard sends, then drives them through the real
 * running backend — same "no browser-automation tool available" posture
 * as TASK 10's verify-auth.mjs, verifying the mechanism the UI depends on
 * rather than clicking through the React UI itself.
 *
 * Usage: node scripts/verify-gifts.mjs
 */
import { readFileSync } from 'fs';
import { createClient } from '@supabase/supabase-js';
import axios from 'axios';

for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] ??= m[2];
}

let pass = 0;
let fail = 0;
function check(label, condition, detail) {
  if (condition) {
    console.log(`  ✅ ${label}`);
    pass++;
  } else {
    console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`);
    fail++;
  }
}

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

// Mirrors src/lib/giftPayload.js:buildGiftPayload exactly.
function buildGiftPayload({ type, details, rules }) {
  const base = {
    type,
    title_nl: details.name,
    title_en: details.name,
    description_nl: details.shortDescription,
    description_en: details.shortDescription,
    category: rules.category,
    validity_days: rules.validityDays,
    end_date: rules.endDate || null,
    quantity_limit: rules.quantityLimit || null,
    image_url: details.imageUrl || null,
  };
  if (type === 'value') {
    const cents = Math.round(details.giftAmount * 100);
    return { ...base, price_cents: cents, value_cents: cents, offer_conditions_nl: rules.terms || null, offer_conditions_en: rules.terms || null };
  }
  const conditions = `For ${rules.peopleCount} ${rules.peopleCount === 1 ? 'person' : 'people'}.${rules.reservationRequired ? ' Reservation required.' : ''}`;
  return { ...base, price_cents: Math.round(details.sellingPrice * 100), value_cents: null, offer_conditions_nl: conditions, offer_conditions_en: conditions };
}

async function main() {
  console.log('\n🧪  TASK 11 — Real Gifts Pages End-to-End Verification\n');

  // ── Sign in as the real test partner ──────────────────────────────────
  const { data: authData, error: authErr } = await supabase.auth.signInWithPassword({
    email: 'delivered+lg-frontend-owner-1788175966646@resend.dev',
    password: 'SmokeTest!1788175966646',
  });
  check('Real Supabase sign-in succeeds', !authErr && !!authData.session, authErr?.message);
  const headers = { Authorization: `Bearer ${authData.session.access_token}` };

  // ── Location resolution (multi-location partner — LocationPicker path) ─
  console.log('\n── Location resolution ─────────────────────────────');
  const locRes = await axios.get(`${API}/api/business/locations`, { headers });
  check('GET /api/business/locations returns the 2 real test locations', locRes.status === 200 && locRes.data.length === 2, JSON.stringify(locRes.data));
  const locationId = locRes.data[0].id;

  const capRes = await axios.get(`${API}/api/business/capabilities`, { headers });
  check('gifts capability is enabled on the test partner', capRes.data?.capabilities?.some?.((c) => c.capability === 'gifts' && c.enabled) ?? JSON.stringify(capRes.data).includes('"gifts"'), JSON.stringify(capRes.data));

  const subRes = await axios.get(`${API}/api/business/subscription`, { headers });
  check('subscription is active on the test partner', subRes.data?.subscription?.access_active === true, JSON.stringify(subRes.data));

  // ── Value gift: create -> publish -> pause -> resume -> duplicate ──────
  console.log('\n── Value gift lifecycle ─────────────────────────────');
  const valuePayload = buildGiftPayload({
    type: 'value',
    details: { name: '[SMOKE TEST] €50 Credit', shortDescription: 'Spend freely', giftAmount: 50, imageUrl: 'https://example.com/img.png' },
    rules: { category: 'eat_drink', validityDays: 365, quantityLimit: 100, endDate: null, terms: 'Standard terms' },
  });
  check('FIXED RULE: Value payload has price_cents === value_cents (single input drives both)', valuePayload.price_cents === 5000 && valuePayload.value_cents === 5000, JSON.stringify(valuePayload));

  const createRes = await axios.post(`${API}/api/business/locations/${locationId}/lg/gifts`, valuePayload, { headers });
  check('Create Value gift succeeds (201, status=draft)', createRes.status === 201 && createRes.data.status === 'draft', JSON.stringify(createRes.data));
  const valueGiftId = createRes.data.id;

  const publishKey = crypto.randomUUID();
  const publishRes = await axios.post(`${API}/api/business/locations/${locationId}/lg/gifts/${valueGiftId}/publish`, {}, { headers: { ...headers, 'Idempotency-Key': publishKey } });
  check('Publish succeeds (200, status=published)', publishRes.status === 200 && publishRes.data.status === 'published', JSON.stringify(publishRes.data));

  const retryRes = await axios.post(`${API}/api/business/locations/${locationId}/lg/gifts/${valueGiftId}/publish`, {}, { headers: { ...headers, 'Idempotency-Key': publishKey } });
  check('Idempotent retry (same key) returns the identical original result, not a second mutation', retryRes.status === 200 && retryRes.data.status === 'published' && retryRes.data.id === valueGiftId, JSON.stringify(retryRes.data));

  const pauseRes = await axios.post(`${API}/api/business/locations/${locationId}/lg/gifts/${valueGiftId}/pause`, {}, { headers: { ...headers, 'Idempotency-Key': crypto.randomUUID() } });
  check('Pause succeeds (200, status=paused)', pauseRes.status === 200 && pauseRes.data.status === 'paused', JSON.stringify(pauseRes.data));

  const resumeRes = await axios.post(`${API}/api/business/locations/${locationId}/lg/gifts/${valueGiftId}/publish`, {}, { headers: { ...headers, 'Idempotency-Key': crypto.randomUUID() } });
  check('Resume (same publish endpoint, paused->published) succeeds', resumeRes.status === 200 && resumeRes.data.status === 'published', JSON.stringify(resumeRes.data));

  const dupRes = await axios.post(`${API}/api/business/locations/${locationId}/lg/gifts/${valueGiftId}/duplicate`, {}, { headers });
  check('Duplicate succeeds (201, new draft, quantity_sold reset)', dupRes.status === 201 && dupRes.data.status === 'draft' && dupRes.data.quantity_sold === 0 && dupRes.data.id !== valueGiftId, JSON.stringify(dupRes.data));

  // ── Edit allowed on a PUBLISHED gift (real code behavior, not the doc's claim) ──
  const editRes = await axios.patch(`${API}/api/business/locations/${locationId}/lg/gifts/${valueGiftId}`, { title_nl: '[SMOKE TEST] €50 Credit (edited)' }, { headers });
  check('PATCH succeeds on a PUBLISHED gift (confirms docs/KNOWN_ISSUES.md #5 finding — code allows it, doc claim is wrong)', editRes.status === 200 && editRes.data.title_nl.includes('edited'), JSON.stringify(editRes.data));

  // ── Offer gift ───────────────────────────────────────────────────────
  console.log('\n── Offer gift lifecycle ─────────────────────────────');
  const offerPayload = buildGiftPayload({
    type: 'offer',
    details: { name: '[SMOKE TEST] Dinner for Two', shortDescription: 'A complete dining experience', whatIsIncluded: 'Starter, main, dessert', sellingPrice: 69, imageUrl: 'https://example.com/dinner.png' },
    rules: { category: 'eat_drink', validityDays: 180, peopleCount: 2, reservationRequired: true, quantityLimit: 50, endDate: null, terms: '' },
  });
  check('Offer payload composes people/reservation into offer_conditions (no backend column exists — docs/KNOWN_ISSUES.md #4)', offerPayload.offer_conditions_nl === 'For 2 people. Reservation required.', offerPayload.offer_conditions_nl);

  const offerCreateRes = await axios.post(`${API}/api/business/locations/${locationId}/lg/gifts`, offerPayload, { headers });
  check('Create Offer gift succeeds (201)', offerCreateRes.status === 201 && offerCreateRes.data.type === 'offer', JSON.stringify(offerCreateRes.data));
  const offerGiftId = offerCreateRes.data.id;

  const offerPublishRes = await axios.post(`${API}/api/business/locations/${locationId}/lg/gifts/${offerGiftId}/publish`, {}, { headers: { ...headers, 'Idempotency-Key': crypto.randomUUID() } });
  check('Publish Offer gift succeeds', offerPublishRes.status === 200 && offerPublishRes.data.status === 'published', JSON.stringify(offerPublishRes.data));

  // ── List + tab counts ────────────────────────────────────────────────
  console.log('\n── Gifts list ────────────────────────────────────────');
  const listRes = await axios.get(`${API}/api/business/locations/${locationId}/lg/gifts`, { headers });
  check('List returns both real gifts', listRes.status === 200 && listRes.data.gifts.some((g) => g.id === valueGiftId) && listRes.data.gifts.some((g) => g.id === offerGiftId), `count=${listRes.data.gifts?.length}`);

  // ── "Ended" derivation (Finding 1) — verified against REAL data, not just unit logic ──
  console.log('\n── "Ended" derivation (Finding 1) ──────────────────');
  // Mirrors src/lib/giftStatus.js:isEnded exactly.
  function isEnded(gift) {
    if (gift.status !== 'published') return false;
    const pastCutoff = !!gift.end_date && new Date(gift.end_date) < new Date();
    const limitReached = gift.quantity_limit != null && gift.quantity_sold >= gift.quantity_limit;
    return pastCutoff || limitReached;
  }
  const freshList = (await axios.get(`${API}/api/business/locations/${locationId}/lg/gifts`, { headers })).data.gifts;
  const valueGiftNow = freshList.find((g) => g.id === valueGiftId);
  check('A real published gift with a future end_date and low sold count is NOT Ended', valueGiftNow && !isEnded(valueGiftNow), JSON.stringify(valueGiftNow));

  // Directly set a past end_date on the real row (service-role client —
  // same shortcut precedent every backend smoke test already uses) to
  // prove the derivation flips to true against real data, not just logic
  // reviewed in isolation. No PATCH endpoint call needed for this — this
  // is verifying the CLIENT-SIDE derivation function against a real row
  // shape, not a backend behavior.
  const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  await supabaseAdmin.from('gifts').update({ end_date: new Date(Date.now() - 86400000).toISOString() }).eq('id', valueGiftId);
  const afterCutoff = (await axios.get(`${API}/api/business/locations/${locationId}/lg/gifts/${valueGiftId}`, { headers })).data;
  check('The SAME gift, now with a past end_date, correctly derives Ended=true', isEnded(afterCutoff), JSON.stringify(afterCutoff));
  check('...while gifts.status itself is still "published" — confirming Ended is derived, not stored (Finding 1)', afterCutoff.status === 'published', afterCutoff.status);

  // ── Distinct 403 gate errors ─────────────────────────────────────────
  console.log('\n── Distinct 403 gate error codes ───────────────────');
  await supabaseAdmin.from('business_capabilities').update({ enabled: false }).eq('partner_id', '0d5dac5f-dd30-458e-89c7-db17df7f36ef').eq('capability', 'gifts');
  const capBlockedRes = await axios.get(`${API}/api/business/locations/${locationId}/lg/gifts`, { headers, validateStatus: () => true });
  check('Disabling gifts capability produces the distinct capability_disabled code', capBlockedRes.status === 403 && capBlockedRes.data.error === 'capability_disabled', JSON.stringify(capBlockedRes.data));
  await supabaseAdmin.from('business_capabilities').update({ enabled: true }).eq('partner_id', '0d5dac5f-dd30-458e-89c7-db17df7f36ef').eq('capability', 'gifts');

  await supabaseAdmin.from('lg_subscriptions').update({ status: 'expired', current_period_end: new Date(Date.now() - 86400000).toISOString() }).eq('partner_id', '0d5dac5f-dd30-458e-89c7-db17df7f36ef');
  const subBlockedRes = await axios.get(`${API}/api/business/locations/${locationId}/lg/gifts`, { headers, validateStatus: () => true });
  check('An expired subscription produces the distinct subscription_inactive code', subBlockedRes.status === 403 && subBlockedRes.data.error === 'subscription_inactive', JSON.stringify(subBlockedRes.data));
  await supabaseAdmin.from('lg_subscriptions').update({ status: 'active', current_period_end: new Date(Date.now() + 365 * 86400000).toISOString() }).eq('partner_id', '0d5dac5f-dd30-458e-89c7-db17df7f36ef');

  console.log('\n── Summary ───────────────────────────────────────────');
  console.log(`  ${pass} passed, ${fail} failed\n`);
  console.log('  Test data created this run (not cleaned up, matching prior smoke-test precedent):');
  console.log(`    location: ${locationId}`);
  console.log(`    value gift: ${valueGiftId}`);
  console.log(`    value gift duplicate: ${dupRes.data.id}`);
  console.log(`    offer gift: ${offerGiftId}\n`);

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err.response?.data ?? err.message);
  process.exit(1);
});
