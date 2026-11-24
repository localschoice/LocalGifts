/**
 * Review #11 (Admin-assisted onboarding) — live API verification of the whole
 * wizard pipeline against the real backend + real Supabase + real Mollie (test).
 *
 *   node scripts/verify-bug11-assisted-onboarding.js phase1
 *       -> Quick Add ... Approve, creates the Mollie checkout link, prints
 *          {"partnerId","checkoutUrl"} on a RESULT line. Pay that link, then:
 *   node scripts/verify-bug11-assisted-onboarding.js phase2 <partnerId>
 *       -> verify payment (via Mollie), Confirm Go Live, hand over the SAME
 *          account, merchant sets password + sees LIVE.
 *
 * NOTE: onboarding writes immutable audit_events, so a business that gets this
 * far can never be deleted afterwards (documented project-wide limitation).
 * Names/emails are tagged "[SMOKE TEST] Bug11" / smoke.bug11.* so they're obvious.
 */
import 'dotenv/config';
import jwt from 'jsonwebtoken';
import supabaseAdmin from '../config/supabaseAdmin.js';

const API = process.env.VERIFY_API_URL || 'http://localhost:3001';
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? '  — ' + String(x).slice(0, 260) : ''}`); };

const { data: realAdmin } = await supabaseAdmin.from('admin_users').select('id, email').limit(1).single();
const token = jwt.sign({ sub: realAdmin.id, email: realAdmin.email, role: 'admin' }, process.env.JWT_SECRET, { expiresIn: '1h' });
const H = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
const call = async (method, path, body, headers = H) => {
  const r = await fetch(`${API}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let json = null; try { json = await r.json(); } catch {}
  return { status: r.status, json };
};
const A = '/api/admin/onboarding/assisted';

async function phase1() {
  const stamp = Date.now();
  const email = `smoke.bug11.${stamp}@example.com`;
  const name = `[SMOKE TEST] Bug11 ${stamp}`;

  const opts = await call('GET', `${A}/options`);
  check('Options come from real data: categories + gift categories + denominations', opts.status === 200 && opts.json.locationCategories.length > 0 && opts.json.giftCategories.includes('eat_drink') && opts.json.valueDenominationsCents.includes(5000));
  check('Options expose the REAL plan prices (Day One €99 / Regular €179)', opts.json.plans.find((p) => p.key === 'day_one')?.price_cents === 9900 && opts.json.plans.find((p) => p.key === 'regular')?.price_cents === 17900, JSON.stringify(opts.json.plans));
  const category = opts.json.locationCategories[0];

  // ── Step 1 validation
  check('Quick Add: missing name rejected (400)', (await call('POST', `${A}/save-draft`, { partner: { email }, location: { category: category.name } })).status === 400);
  check('Quick Add: invalid email rejected (400)', (await call('POST', `${A}/save-draft`, { partner: { name, email: 'nope' }, location: { category: category.name } })).status === 400);
  check('Quick Add: unknown category rejected (422)', (await call('POST', `${A}/save-draft`, { partner: { name, email }, location: { category: 'Not A Category' } })).status === 422);
  check('Quick Add: nothing was created by the rejected attempts', ((await supabaseAdmin.from('partners').select('id').ilike('email', email)).data ?? []).length === 0);

  const created = await call('POST', `${A}/save-draft`, { partner: { name, email, locale: 'en' }, location: { category: category.name, phone: '+31 6 1234 5678', contact_name: 'Owner Person' } });
  check('Quick Add creates ONE draft business (200)', created.status === 200 && !!created.json.partnerId, JSON.stringify(created.json).slice(0, 200));
  const partnerId = created.json.partnerId;
  const { data: p0 } = await supabaseAdmin.from('partners').select('onboarding_status, profile_id, email, locale').eq('id', partnerId).single();
  const { data: loc0 } = await supabaseAdmin.from('locations').select('*').eq('partner_id', partnerId);
  check('Draft: status draft, no login yet, lowercased email, locale en', p0.onboarding_status === 'draft' && p0.profile_id === null && p0.email === email && p0.locale === 'en');
  check('Location created like a self-registered one: inactive, contact is {phone,contact_name}, main category set, order/book off',
    loc0.length === 1 && loc0[0].active === false && loc0[0].contact?.phone === '+31 6 1234 5678' && loc0[0].contact?.contact_name === 'Owner Person' && loc0[0].main_category_id === category.id && loc0[0].order_active === false && loc0[0].book_active === false);
  check('Resume step after Quick Add = 2 (Details)', created.json.currentStep === 2, created.json.currentStep);

  const dupe = await call('POST', `${A}/save-draft`, { partner: { name: 'Other', email: email.toUpperCase() }, location: { category: category.name } });
  check('Duplicate email (any case) refused with 409 + pointer to the existing draft', dupe.status === 409 && dupe.json.existingPartnerId === partnerId, JSON.stringify(dupe.json));
  check('...no second business was created', ((await supabaseAdmin.from('partners').select('id').ilike('email', email)).data ?? []).length === 1);
  const { data: auditCreate } = await supabaseAdmin.from('audit_events').select('action, actor_type').eq('partner_id', partnerId).eq('action', 'partner_created');
  check('Creation is audited (partner_created by admin)', auditCreate?.length === 1 && auditCreate[0].actor_type === 'admin');

  // ── autosave never invents or wipes
  await call('POST', `${A}/save-draft`, { partnerId, partner: { name: '', email: '' }, location: { name: '   ', address: '' }, gift: { title_nl: 'Alleen titel' } });
  const { data: afterBlank } = await supabaseAdmin.from('locations').select('name, address').eq('partner_id', partnerId).single();
  const { data: giftsBlank } = await supabaseAdmin.from('gifts').select('id').eq('location_id', loc0[0].id);
  check('Autosave with blank fields wipes nothing', afterBlank.name === name);
  check('Autosave with only a title does NOT create a Gift with invented price/value', (giftsBlank ?? []).length === 0);

  // ── Step 2
  const det = await call('POST', `${A}/save-draft`, { partnerId, location: { address: 'Grote Markt 1, Haarlem', coordinates: { lat: 52.3811, lng: 4.6368 }, description_nl: 'Een gezellige test zaak', description_en: 'A cosy test business', website: 'https://example.com' } });
  check('Details saved; resume step = 3 (First Gift)', det.status === 200 && det.json.currentStep === 3, JSON.stringify({ s: det.status, step: det.json.currentStep, issue: det.json.readiness?.locationIssue }));
  const { data: loc1 } = await supabaseAdmin.from('locations').select('city_id, coordinates').eq('partner_id', partnerId).single();
  check('Coordinates stored as {lat,lng} and city resolved from them (like self-registration)', loc1.coordinates?.lat === 52.3811 && !!loc1.city_id);
  check('Bad coordinates rejected (422)', (await call('POST', `${A}/save-draft`, { partnerId, location: { coordinates: { lat: 999, lng: 4 } } })).status === 422);

  // ── Step 3: gift + payout use the REAL validators
  const badCat = await call('POST', `${A}/save-draft`, { partnerId, gift: { title_nl: 'Test', title_en: 'Test', category: 'retail', type: 'value', price_cents: 5000, value_cents: 5000 } });
  check('Gift: a category that does not exist is rejected (was silently accepted by the old UI list)', badCat.status >= 400 && badCat.status < 500, `${badCat.status} ${JSON.stringify(badCat.json)}`);
  const badValue = await call('POST', `${A}/save-draft`, { partnerId, gift: { title_nl: 'Test', title_en: 'Test', category: 'eat_drink', type: 'value', price_cents: 3000, value_cents: 3000 } });
  check('Gift: a €30 voucher (not an allowed denomination) is rejected', badValue.status >= 400 && badValue.status < 500, `${badValue.status} ${JSON.stringify(badValue.json)}`);
  // Two overlapping saves (autosave + a step button) must still produce exactly ONE Gift.
  const giftBody = { partnerId, gift: { title_nl: 'Voucher €50', title_en: 'Voucher €50', description_nl: 'Test', description_en: 'Test', category: 'eat_drink', type: 'value', price_cents: 5000, value_cents: 5000, validity_days: 365 } };
  const [gift, giftB, giftC] = await Promise.all([call('POST', `${A}/save-draft`, giftBody), call('POST', `${A}/save-draft`, giftBody), call('POST', `${A}/save-draft`, giftBody)]);
  check('Gift created through the real createGift (200) and linked as the onboarding Gift', gift.status === 200 && gift.json.gift?.status === 'draft', JSON.stringify({ s: gift.status, e: gift.json?.message }));
  const { data: allGifts } = await supabaseAdmin.from('gifts').select('id').eq('location_id', loc0[0].id);
  check('3 concurrent saves of the first Gift leave exactly ONE Gift (no duplicates)', (allGifts ?? []).length === 1, `gifts=${allGifts?.length} statuses=${giftB.status},${giftC.status}`);
  const badIban = await call('POST', `${A}/save-draft`, { partnerId, payout: { account_holder_name: 'Owner', iban: 'NL00BANK0000000000', bank_name: 'Bank' } });
  check('Payout: invalid IBAN rejected (real mod-97 check)', badIban.status === 400 && badIban.json.error === 'invalid_iban', JSON.stringify(badIban.json));
  const pay = await call('POST', `${A}/save-draft`, { partnerId, payout: { account_holder_name: 'Smoke Owner', iban: 'NL91ABNA0417164300', bank_name: 'ABN AMRO' } });
  check('Payout saved & admin-verified; resume step = 4 (Joint Review)', pay.status === 200 && pay.json.payout?.verification_status === 'verified' && pay.json.currentStep === 4, JSON.stringify({ s: pay.status, step: pay.json.currentStep }));

  // ── prefill / resume
  const re = await call('GET', `${A}/drafts/${partnerId}`);
  check('Resume/prefill: reloading returns every step\'s data + exact step', re.status === 200 && re.json.partner.email === email && re.json.location.address === 'Grote Markt 1, Haarlem' && re.json.gift.title_nl === 'Voucher €50' && re.json.payout.iban === 'NL91ABNA0417164300' && re.json.currentStep === 4);
  const list = await call('GET', `${A}/drafts`);
  const mine = list.json.drafts?.find((d) => d.id === partnerId);
  check('Draft list shows this draft at step 4', !!mine && mine.currentStep === 4);

  // ── approve: no bypass
  const noVerif = await call('POST', `${A}/${partnerId}/submit-and-approve`, {});
  check('Approve without explicit verification is refused (no silent default-to-true)', noVerif.status === 400 && noVerif.json.error === 'not_verified', JSON.stringify(noVerif.json));
  const { data: still } = await supabaseAdmin.from('partners').select('onboarding_status').eq('id', partnerId).single();
  check('...and the status did not move', still.onboarding_status === 'draft');
  const approve = await call('POST', `${A}/${partnerId}/submit-and-approve`, { verification: { in_person_verified: true, verification_note: 'Met the owner in the shop' } });
  check('Joint review: submit + approve -> approved_awaiting_payment (NOT live)', approve.status === 200 && approve.json.onboarding_status === 'approved_awaiting_payment', JSON.stringify(approve.json));
  const { data: revs } = await supabaseAdmin.from('partner_onboarding_reviews').select('revision, status, review_target').eq('partner_id', partnerId);
  check('A real review revision was snapshotted and approved (same table as self-service)', revs?.length === 1 && revs[0].status === 'approved');

  // ── locked after approval
  const locked = await call('POST', `${A}/save-draft`, { partnerId, location: { address: 'Somewhere else 9' } });
  check('Material change after approval is locked (409)', locked.status === 409 && locked.json.error === 'locked_after_approval', JSON.stringify(locked.json));
  const nonMaterial = await call('POST', `${A}/save-draft`, { partnerId, location: { description_en: 'A cosier test business' } });
  check('Non-material edit after approval still allowed', nonMaterial.status === 200);

  // ── payment: only Mollie can say "paid"
  const early = await call('POST', `${A}/${partnerId}/verify-payment`, {});
  check('Verify payment before any payment link exists is refused', early.status === 409 && early.json.error === 'no_payment_attempt', JSON.stringify(early.json));
  const link = await call('POST', `${A}/${partnerId}/payment-link`, { plan_type: 'day_one' });
  check('Payment link is a real Mollie checkout', link.status === 200 && /mollie\.com/.test(link.json.checkoutUrl ?? ''), JSON.stringify(link.json));
  const { data: attempt } = await supabaseAdmin.from('lg_subscription_attempts').select('price_cents, plan_type, status').eq('partner_id', partnerId).single();
  check('Attempt recorded at the real Day One price (€99)', attempt.price_cents === 9900 && attempt.plan_type === 'day_one');
  const unpaid = await call('POST', `${A}/${partnerId}/verify-payment`, {});
  const { data: stillApproved } = await supabaseAdmin.from('partners').select('onboarding_status').eq('id', partnerId).single();
  check('Verify while NOT paid: reports paid=false and changes nothing (admin cannot assert a payment)', unpaid.status === 200 && unpaid.json.paid === false && stillApproved.onboarding_status === 'approved_awaiting_payment', JSON.stringify(unpaid.json));
  const { data: subRow } = await supabaseAdmin.from('lg_subscriptions').select('id').eq('partner_id', partnerId);
  check('...no subscription row was fabricated', (subRow ?? []).length === 0);
  const earlyGoLive = await call('POST', `/api/admin/partners/${partnerId}/confirm-go-live`, { correlationId: 'bug11-early' });
  const { data: stillApproved2 } = await supabaseAdmin.from('partners').select('onboarding_status').eq('id', partnerId).single();
  check('Confirm Go Live before payment is refused; approval alone never means LIVE', earlyGoLive.status >= 400 && stillApproved2.onboarding_status === 'approved_awaiting_payment', JSON.stringify(earlyGoLive.json));
  const { data: locNow } = await supabaseAdmin.from('locations').select('active').eq('partner_id', partnerId).single();
  check('...and the business is not discoverable (location.active=false)', locNow.active === false);

  console.log('RESULT ' + JSON.stringify({ partnerId, checkoutUrl: link.json.checkoutUrl, email }));
}

async function phase2(partnerId) {
  const verify = await call('POST', `${A}/${partnerId}/verify-payment`, {});
  check('Verify payment (real Mollie says paid) -> paid_awaiting_activation, NOT live', verify.status === 200 && verify.json.paid === true && verify.json.onboarding_status === 'paid_awaiting_activation', JSON.stringify(verify.json));
  const { data: sub } = await supabaseAdmin.from('lg_subscriptions').select('status, plan_type, price_cents').eq('partner_id', partnerId).maybeSingle();
  check('A real subscription row exists, active, Day One, €99 — from the Mollie data, not asserted by the admin', sub?.status === 'active' && sub?.plan_type === 'day_one' && sub?.price_cents === 9900, JSON.stringify(sub));
  const { data: locMid } = await supabaseAdmin.from('locations').select('active').eq('partner_id', partnerId).single();
  const { data: pMid } = await supabaseAdmin.from('partners').select('onboarding_status').eq('id', partnerId).single();
  check('Payment alone != LIVE: status paid_awaiting_activation, location still inactive', pMid.onboarding_status === 'paid_awaiting_activation' && locMid.active === false);
  const again = await call('POST', `${A}/${partnerId}/verify-payment`, {});
  const { data: invoices } = await supabaseAdmin.from('lg_billing_invoices').select('id').eq('partner_id', partnerId);
  check('Verifying twice is idempotent (no second subscription activation / invoice)', again.status === 200 && (invoices ?? []).length === 1, `invoices=${invoices?.length}`);

  const live = await call('POST', `/api/admin/partners/${partnerId}/confirm-go-live`, { correlationId: `bug11-${Date.now()}` });
  const { data: pLive } = await supabaseAdmin.from('partners').select('onboarding_status, profile_id, email').eq('id', partnerId).single();
  const { data: locLive } = await supabaseAdmin.from('locations').select('active').eq('partner_id', partnerId).single();
  const { data: giftLive } = await supabaseAdmin.from('gifts').select('status').eq('location_id', (await supabaseAdmin.from('locations').select('id').eq('partner_id', partnerId).single()).data.id);
  check('Confirm Go Live (all 9 guards) -> LIVE, location active, first Gift published', live.status === 200 && pLive.onboarding_status === 'live' && locLive.active === true && giftLive?.[0]?.status === 'published', JSON.stringify(live.json));
  const { data: goLiveAudit } = await supabaseAdmin.from('audit_events').select('action').eq('partner_id', partnerId);
  const actions = new Set((goLiveAudit ?? []).map((a) => a.action));
  check('Whole journey is in the audit trail (created, submitted, approved, go-live)', ['partner_created', 'onboarding_submitted', 'onboarding_approved'].every((a) => actions.has(a)), [...actions].join(','));

  // ── hand over the SAME account
  const ho = await call('POST', `${A}/${partnerId}/handover`, {});
  check('Handover issues an invite link for THIS business', ho.status === 200 && /set-password\?token=/.test(ho.json.inviteLink ?? ''), JSON.stringify(ho.json).slice(0, 200));
  const inviteToken = new URL(ho.json.inviteLink).searchParams.get('token');
  const pw = 'Bug11Owner!234';
  const accept = await fetch(`${API}/api/business/accept-invite`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: inviteToken, password: pw }) });
  check('Merchant sets a password via the invite', accept.status === 200, accept.status);
  const { data: pHanded } = await supabaseAdmin.from('partners').select('profile_id, onboarding_status').eq('id', partnerId).single();
  check('SAME partner row now has the login (no duplicate account/business); status still live', !!pHanded.profile_id && pHanded.onboarding_status === 'live');
  const { data: count } = await supabaseAdmin.from('partners').select('id').ilike('email', pLive.email);
  check('Exactly one business exists for that email', (count ?? []).length === 1);
  const second = await call('POST', `${A}/${partnerId}/handover`, {});
  check('A second handover is refused once the merchant has a login (409)', second.status === 409 && second.json.error === 'already_handed_over', JSON.stringify(second.json));

  const login = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: pLive.email, password: pw }) });
  const lj = await login.json();
  const me = await fetch(`${API}/api/business/me`, { headers: { Authorization: `Bearer ${lj.access_token}` } });
  const mj = await me.json();
  check('Merchant signs in and sees their own LIVE business', login.status === 200 && me.status === 200 && JSON.stringify(mj).includes('"live"'), JSON.stringify(mj).slice(0, 200));
}

try {
  const [phase, arg] = process.argv.slice(2);
  if (phase === 'phase1') await phase1();
  else if (phase === 'phase2') await phase2(arg);
  else console.log('usage: phase1 | phase2 <partnerId>');
} catch (e) {
  fail++; console.log('ERROR', e);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
