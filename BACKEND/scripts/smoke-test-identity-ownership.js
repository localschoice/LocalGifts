/**
 * scripts/smoke-test-identity-ownership.js
 *
 * TASK 20 — Identity & Ownership Backend: live regression test for all four
 * parts (Favorites, My Gifts/Given, AUTH-01, RCV-02) against the real
 * running server + real Supabase writes.
 *
 * What this proves:
 *   Part 1 — a Gift favorite is created, appears in GET /api/likes?type=gift
 *            and in GET /api/likes/ids's gift_ids, and a Place favorite
 *            still works unaffected by the widened entity_type.
 *   Part 2 — a signed-in buyer's self-purchase appears in My Gifts (Active),
 *            a redeemed one appears in My Gifts (Used), a sent gift appears
 *            in Given with sender-side-only fields (no recipient_email) —
 *            each list's §20.5 ordering verified with a real multi-row case.
 *   Part 3 — AUTH-01: a real guest purchase, followed by POST /api/auth/register
 *            with the matching email, results in that purchase showing up in
 *            My Gifts afterward. Also proves the login-trigger extension:
 *            a guest purchase made under an ALREADY-EXISTING account's email
 *            gets claimed on that account's next POST /api/auth/login.
 *   Part 4 — RCV-02: a received gift's secure link, claimed while signed in
 *            as a DIFFERENT email than recipient_email (proving the
 *            token-is-sufficient ownership rule, not email-match), appears
 *            in My Gifts afterward; a second claim by a different account
 *            is correctly rejected (409); re-claiming with the same account
 *            is an idempotent no-op (200).
 *
 * Uses [SMOKE TEST] labeling and delivered+...@resend.dev test addresses
 * throughout. Not cleaned up (established convention for LG smoke tests).
 *
 * Usage: node scripts/smoke-test-identity-ownership.js
 * Requires: the local dev server running on PORT (default 3001).
 */

import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import supabaseAnon from '../config/supabase.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
const RUN_ID = Date.now();
const PASSWORD = `SmokeTest!${RUN_ID}`;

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

async function createConfirmedCustomer(tag) {
  const email = `delivered+lg-identity-${tag}-${RUN_ID}@resend.dev`;
  const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email, password: PASSWORD, email_confirm: true, user_metadata: { name: `[SMOKE TEST] ${tag}` },
  });
  if (authErr) throw new Error(`createConfirmedCustomer(${tag}): ${authErr.message}`);
  await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, name: `[SMOKE TEST] ${tag}`, email, locale: 'en' });
  const { data: session, error: signInErr } = await supabaseAnon.auth.signInWithPassword({ email, password: PASSWORD });
  if (signInErr) throw new Error(`createConfirmedCustomer(${tag}) sign-in: ${signInErr.message}`);
  return { id: authUser.user.id, email, authHeader: { Authorization: `Bearer ${session.session.access_token}` } };
}

async function setupLocationAndGift() {
  const { data: location, error: locErr } = await supabaseAdmin
    .from('locations')
    .insert({
      name: `[SMOKE TEST] LG Identity QA ${RUN_ID}`,
      slug: `smoke-test-lg-identity-qa-${RUN_ID}`,
      category: 'Bar & Café',
      description_nl: 'Testlocatie.', description_en: 'Test location.',
      address: 'Test Street 1', active: true,
      scan_token: crypto.randomBytes(32).toString('hex'),
    })
    .select().single();
  if (locErr) throw new Error(`setup location: ${locErr.message}`);

  const { data: gift, error: giftErr } = await supabaseAdmin
    .from('gifts')
    .insert({
      location_id: location.id, type: 'value',
      title_nl: '[SMOKE TEST] Cadeaukaart', title_en: '[SMOKE TEST] Gift card',
      category: 'eat_drink', price_cents: 2000, value_cents: 2000, validity_days: 365, status: 'published',
    })
    .select().single();
  if (giftErr) throw new Error(`setup gift: ${giftErr.message}`);

  return { location, gift };
}

function insertInstance(overrides) {
  return supabaseAdmin.from('gift_instances').insert({
    gift_id_public: crypto.randomBytes(9).toString('base64url').slice(0, 12),
    secure_token: crypto.randomBytes(32).toString('hex'),
    value_cents: 2000, balance_cents: 2000, price_paid_cents: 2000,
    ...overrides,
  }).select().single();
}

async function main() {
  console.log('');
  console.log('🧪  TASK 20 — Identity & Ownership Smoke Test');
  console.log(`    run id: ${RUN_ID}`);
  console.log('');

  console.log('── Setup ─────────────────────────────────────────────');
  const { location, gift } = await setupLocationAndGift();
  const customerA = await createConfirmedCustomer('customerA');
  const customerB = await createConfirmedCustomer('customerB');
  const customerC = await createConfirmedCustomer('customerC');
  console.log(`  location: ${location.id}, gift: ${gift.id}`);
  console.log(`  customerA: ${customerA.id}, customerB: ${customerB.id}, customerC: ${customerC.id}`);
  console.log('');

  // ══ Part 1: Favorites ═══════════════════════════════════════════════════
  console.log('── Part 1: Favorites (Gift + Place) ─────────────────────');

  const likeGift = await fetch(`${APP_URL}/api/likes`, {
    method: 'POST', headers: { ...customerA.authHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({ entity_type: 'gift', entity_id: gift.id }),
  });
  check('POST /api/likes {entity_type:"gift"} returns 201', likeGift.status === 201, JSON.stringify(await likeGift.clone().json()));

  const likePlace = await fetch(`${APP_URL}/api/likes`, {
    method: 'POST', headers: { ...customerA.authHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({ entity_type: 'location', entity_id: location.id }),
  });
  check('POST /api/likes {entity_type:"location"} still returns 201 (Place favoriting unaffected)', likePlace.status === 201, JSON.stringify(await likePlace.clone().json()));

  const likedGiftList = await fetch(`${APP_URL}/api/likes?type=gift`, { headers: customerA.authHeader });
  const likedGiftBody = await likedGiftList.json();
  check('GET /api/likes?type=gift returns the favorited gift, with a Discover-card-shaped gift field',
    likedGiftBody.items?.length === 1 && likedGiftBody.items[0].entity_id === gift.id && likedGiftBody.items[0].gift?.id === gift.id,
    JSON.stringify(likedGiftBody));

  const likedIds = await (await fetch(`${APP_URL}/api/likes/ids`, { headers: customerA.authHeader })).json();
  check('GET /api/likes/ids includes gift_ids with the favorited gift, and location_ids with the favorited place',
    likedIds.gift_ids?.includes(gift.id) && likedIds.location_ids?.includes(location.id),
    JSON.stringify(likedIds));
  console.log('');

  // ══ Part 2: My Gifts & Given ════════════════════════════════════════════
  console.log('── Part 2: My Gifts (Active/Used ordering) & Given ──────');

  const now = Date.now();
  const { data: selfNear } = await insertInstance({
    gift_template_id: gift.id, location_id: location.id, type: 'value',
    buyer_email: customerA.email, buyer_profile_id: customerA.id, is_gift: false,
    status: 'delivered', delivered_at: new Date().toISOString(),
    expires_at: new Date(now + 5 * 86400_000).toISOString(), // 5 days out — nearer
  });
  const { data: selfFar } = await insertInstance({
    gift_template_id: gift.id, location_id: location.id, type: 'value',
    buyer_email: customerA.email, buyer_profile_id: customerA.id, is_gift: false,
    status: 'delivered', delivered_at: new Date().toISOString(),
    expires_at: new Date(now + 30 * 86400_000).toISOString(), // 30 days out — farther
  });
  const { data: selfNullExpiry } = await insertInstance({
    gift_template_id: gift.id, location_id: location.id, type: 'value',
    buyer_email: customerA.email, buyer_profile_id: customerA.id, is_gift: false,
    status: 'delivered', delivered_at: new Date().toISOString(), expires_at: null, // no expiry — must sort LAST
  });

  const myGiftsActive = await (await fetch(`${APP_URL}/api/lg/me/gifts?tab=active`, { headers: customerA.authHeader })).json();
  const activeIds = (myGiftsActive.items ?? []).map((i) => i.id);
  check('My Gifts (Active) returns all 3 self-purchases', activeIds.length === 3, JSON.stringify(activeIds));
  check('§20.5 ordering: nearest expires_at first, null expiry last (near, far, null)',
    activeIds[0] === selfNear.id && activeIds[1] === selfFar.id && activeIds[2] === selfNullExpiry.id,
    JSON.stringify(activeIds));

  // Used tab — two redeemed instances with different real redemption timestamps
  const { data: usedOlder } = await insertInstance({
    gift_template_id: gift.id, location_id: location.id, type: 'value',
    buyer_email: customerA.email, buyer_profile_id: customerA.id, is_gift: false,
    status: 'redeemed', delivered_at: new Date().toISOString(), balance_cents: 0,
  });
  await supabaseAdmin.from('gift_redemptions').insert({
    gift_instance_id: usedOlder.id, location_id: location.id, amount_cents: 2000,
    balance_before_cents: 2000, balance_after_cents: 0, result: 'success',
    redeemed_at: new Date(now - 2 * 86400_000).toISOString(), // 2 days ago
  });

  const { data: usedNewer } = await insertInstance({
    gift_template_id: gift.id, location_id: location.id, type: 'value',
    buyer_email: customerA.email, buyer_profile_id: customerA.id, is_gift: false,
    status: 'redeemed', delivered_at: new Date().toISOString(), balance_cents: 0,
  });
  await supabaseAdmin.from('gift_redemptions').insert({
    gift_instance_id: usedNewer.id, location_id: location.id, amount_cents: 2000,
    balance_before_cents: 2000, balance_after_cents: 0, result: 'success',
    redeemed_at: new Date(now - 1 * 3600_000).toISOString(), // 1 hour ago — more recent
  });

  const myGiftsUsed = await (await fetch(`${APP_URL}/api/lg/me/gifts?tab=used`, { headers: customerA.authHeader })).json();
  const usedIds = (myGiftsUsed.items ?? []).map((i) => i.id);
  check('My Gifts (Used) returns both redeemed instances, most-recently-redeemed first',
    usedIds[0] === usedNewer.id && usedIds[1] === usedOlder.id, JSON.stringify(usedIds));

  // Given — a sent gift, sender-side fields only
  const { data: sentGift } = await insertInstance({
    gift_template_id: gift.id, location_id: location.id, type: 'value',
    buyer_email: customerA.email, buyer_profile_id: customerA.id, is_gift: true,
    recipient_name: '[SMOKE TEST] Recipient Name', recipient_email: `delivered+lg-identity-given-recipient-${RUN_ID}@resend.dev`,
    status: 'delivered', delivered_at: new Date().toISOString(),
  });
  const given = await (await fetch(`${APP_URL}/api/lg/me/given`, { headers: customerA.authHeader })).json();
  const givenItem = (given.items ?? []).find((i) => i.id === sentGift.id);
  check('Given returns the sent gift with recipient_name', givenItem?.recipient_name === '[SMOKE TEST] Recipient Name', JSON.stringify(givenItem));
  check('Given does NOT expose recipient_email (sender-side-only per §9)', givenItem && !('recipient_email' in givenItem), JSON.stringify(givenItem));
  check('Given does NOT expose balance_cents (recipient private usage data)', givenItem && !('balance_cents' in givenItem), JSON.stringify(givenItem));

  // The bought-for-someone-else gift must NOT appear in My Gifts (buyer ≠ owner for an is_gift=true, unclaimed instance)
  const stillNotInMyGifts = !activeIds.includes(sentGift.id) && !usedIds.includes(sentGift.id);
  check('The sent (not yet claimed by recipient) gift does NOT appear in the buyer\'s own My Gifts', stillNotInMyGifts);
  console.log('');

  // ══ Part 3: AUTH-01 ═════════════════════════════════════════════════════
  console.log('── Part 3: AUTH-01 — guest purchase attached on sign-in ──');

  // 3a. Guest purchase, THEN register with the matching email.
  const guestEmail = `delivered+lg-identity-guest-${RUN_ID}@resend.dev`;
  const { data: guestInstance } = await insertInstance({
    gift_template_id: gift.id, location_id: location.id, type: 'value',
    buyer_email: guestEmail, buyer_profile_id: null, is_gift: false,
    status: 'delivered', delivered_at: new Date().toISOString(),
  });
  check('Guest gift_instances row created with buyer_profile_id=null', guestInstance.buyer_profile_id === null);

  const registerRes = await fetch(`${APP_URL}/api/auth/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: '[SMOKE TEST] Guest Claimer', email: guestEmail, password: PASSWORD, locale: 'en' }),
  });
  const registerBody = await registerRes.json();
  check('POST /api/auth/register succeeds (201)', registerRes.status === 201, JSON.stringify(registerBody));

  await new Promise((r) => setTimeout(r, 800)); // claimGuestGiftPurchases is fire-and-forget

  const { data: claimedByRegister } = await supabaseAdmin.from('gift_instances').select('buyer_profile_id').eq('id', guestInstance.id).single();
  check('AUTH-01 (register trigger): the guest purchase\'s buyer_profile_id is now set to the new account',
    claimedByRegister.buyer_profile_id === registerBody.id, JSON.stringify(claimedByRegister));

  // register() creates an unconfirmed account (real verification-email flow)
  // — confirm it directly for this test's sign-in step, same bypass this
  // project's other smoke tests use for their own test accounts.
  await supabaseAdmin.auth.admin.updateUserById(registerBody.id, { email_confirm: true });
  const newAccountSession = await supabaseAnon.auth.signInWithPassword({ email: guestEmail, password: PASSWORD });
  const newAccountAuthHeader = { Authorization: `Bearer ${newAccountSession.data.session.access_token}` };
  const newAccountMyGifts = await (await fetch(`${APP_URL}/api/lg/me/gifts`, { headers: newAccountAuthHeader })).json();
  check('The claimed guest purchase now appears in the new account\'s My Gifts',
    (newAccountMyGifts.items ?? []).some((i) => i.id === guestInstance.id), JSON.stringify(newAccountMyGifts.items?.map((i) => i.id)));

  // 3b. Guest purchase under an ALREADY-EXISTING account's email, claimed on next LOGIN.
  const { data: guestInstance2 } = await insertInstance({
    // Lowercased, matching what a real checkout now stores (TASK 20 fixed
    // controllers/lg.checkout.controller.js to normalize buyer_email — see
    // that fix's own comment) — a case-sensitive mismatch here would be
    // testing a bug that no longer exists in the real write path.
    gift_template_id: gift.id, location_id: location.id, type: 'value',
    buyer_email: customerB.email.toLowerCase(), buyer_profile_id: null, is_gift: false, // customerB already exists — this purchase predates being linked
    status: 'delivered', delivered_at: new Date().toISOString(),
  });

  const loginRes = await fetch(`${APP_URL}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: customerB.email, password: PASSWORD }),
  });
  check('POST /api/auth/login succeeds (200)', loginRes.status === 200, JSON.stringify(await loginRes.clone().json()));

  await new Promise((r) => setTimeout(r, 800)); // claimGuestGiftPurchases is fire-and-forget

  const { data: claimedByLogin } = await supabaseAdmin.from('gift_instances').select('buyer_profile_id').eq('id', guestInstance2.id).single();
  check('AUTH-01 (login-trigger extension): a guest purchase under an already-existing account\'s email is claimed on that account\'s next login',
    claimedByLogin.buyer_profile_id === customerB.id, JSON.stringify(claimedByLogin));
  console.log('');

  // ══ Part 4: RCV-02 ══════════════════════════════════════════════════════
  console.log('── Part 4: RCV-02 — claim a received gift (token-based ownership) ──');

  const { data: receivedGift } = await insertInstance({
    gift_template_id: gift.id, location_id: location.id, type: 'value',
    buyer_email: `delivered+lg-identity-buyer-for-claim-${RUN_ID}@resend.dev`, is_gift: true,
    recipient_name: 'Some Recipient', recipient_email: `delivered+lg-identity-original-recipient-${RUN_ID}@resend.dev`,
    status: 'delivered', delivered_at: new Date().toISOString(),
  });

  // customerB claims it — deliberately a DIFFERENT email than recipient_email,
  // proving the ownership rule is "valid token while signed in", not email match.
  const claimRes = await fetch(`${APP_URL}/api/lg/reveal/${receivedGift.secure_token}/claim`, {
    method: 'POST', headers: customerB.authHeader,
  });
  const claimBody = await claimRes.json();
  check('POST /api/lg/reveal/:token/claim (signed in as an account whose email differs from recipient_email) succeeds',
    claimRes.status === 200 && claimBody.claimed === true, JSON.stringify(claimBody));

  const { data: afterClaim } = await supabaseAdmin.from('gift_instances').select('recipient_profile_id').eq('id', receivedGift.id).single();
  check('recipient_profile_id is now set to the claiming account (customerB)', afterClaim.recipient_profile_id === customerB.id, JSON.stringify(afterClaim));

  const claimerMyGifts = await (await fetch(`${APP_URL}/api/lg/me/gifts`, { headers: customerB.authHeader })).json();
  check('The claimed received gift now appears in the claiming account\'s My Gifts',
    (claimerMyGifts.items ?? []).some((i) => i.id === receivedGift.id), JSON.stringify(claimerMyGifts.items?.map((i) => i.id)));

  // A different account (customerC) attempts to claim the same token — must be rejected.
  const secondClaimRes = await fetch(`${APP_URL}/api/lg/reveal/${receivedGift.secure_token}/claim`, {
    method: 'POST', headers: customerC.authHeader,
  });
  const secondClaimBody = await secondClaimRes.json();
  check('A second claim attempt by a DIFFERENT account is rejected with 409, not silently reassigned',
    secondClaimRes.status === 409, JSON.stringify(secondClaimBody));

  const { data: afterSecondClaim } = await supabaseAdmin.from('gift_instances').select('recipient_profile_id').eq('id', receivedGift.id).single();
  check('recipient_profile_id is still customerB (not overwritten by the rejected second claim)',
    afterSecondClaim.recipient_profile_id === customerB.id, JSON.stringify(afterSecondClaim));

  // customerB re-claims their own already-claimed gift — idempotent no-op success.
  const reclaim = await fetch(`${APP_URL}/api/lg/reveal/${receivedGift.secure_token}/claim`, {
    method: 'POST', headers: customerB.authHeader,
  });
  check('Re-claiming by the SAME account is an idempotent 200 no-op (not an error)', reclaim.status === 200, JSON.stringify(await reclaim.clone().json()));

  // GET /api/lg/reveal/:token itself is unaffected by claiming — still works, unauthenticated.
  const revealStillWorks = await fetch(`${APP_URL}/api/lg/reveal/${receivedGift.secure_token}`);
  check('GET /api/lg/reveal/:secure_token (unauthenticated) still works exactly as before after claiming', revealStillWorks.status === 200);
  console.log('');

  console.log('── Summary ───────────────────────────────────────────');
  console.log(`  ${pass} passed, ${fail} failed`);
  console.log('');
  console.log(`  Test data created this run (not cleaned up, per this project's established convention):`);
  console.log(`    location: ${location.id}, gift: ${gift.id}`);
  console.log(`    customerA: ${customerA.id}, customerB: ${customerB.id}, customerC: ${customerC.id}`);
  console.log('');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('');
  console.error('❌  Smoke test crashed:', err);
  process.exit(1);
});
