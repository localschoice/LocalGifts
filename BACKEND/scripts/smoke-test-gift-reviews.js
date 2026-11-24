/**
 * TASK 37 (Phase 8, part 4) — Split Review Model, real end-to-end.
 *
 * Takes a real business all the way to LIVE (self-register -> submit ->
 * admin approve -> pay, reusing the exact same pipeline
 * smoke-test-onboarding-activation.js already proves), then exercises the
 * NEW per-Gift review gate against real, non-onboarding Gifts for that
 * now-live business, plus a real admin approve/reject pass through the new
 * /api/admin/lg/gift-reviews/* endpoints.
 *
 * Usage: node scripts/smoke-test-gift-reviews.js
 */
import 'dotenv/config';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';
import supabaseAnon from '../config/supabase.js';
import { handleLgSubscriptionWebhook } from '../controllers/lg.subscription.webhook.controller.js';

const APP_URL = `http://localhost:${process.env.PORT || 3001}`;
let passed = 0, failed = 0;
function check(label, cond, extra) {
  if (cond) { passed++; console.log(`  ✅ ${label}`); }
  else { failed++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

const RUN = Date.now();
const OWNER_EMAIL = `giftreview-owner-${RUN}@example.com`;
const OWNER_PASSWORD = 'TestPass123!';
const ADMIN_EMAIL = `giftreview-admin-${RUN}@example.com`;
const ADMIN_PASSWORD = 'TestAdminPass123!';

async function main() {
  console.log('\n🧪 TASK 37 — Split Review Model, real end-to-end\n');

  // ── Setup: get a real, LIVE business (full onboarding pipeline) ────────
  console.log('── Setup: self-register -> submit -> approve -> pay -> LIVE ──');
  const regRes = await fetch(`${APP_URL}/api/business/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ownerName: '[SMOKE TEST] Gift Review Owner', email: OWNER_EMAIL, password: OWNER_PASSWORD,
      businessName: '[SMOKE TEST] Gift Review Biz', category: 'Eat & Drink',
      address: '1 Review Street, Haarlem', phone: '+31201234567', lat: 52.38, lng: 4.63,
    }),
  });
  const regBody = await regRes.json();
  check('Registration succeeds', regRes.status === 201, JSON.stringify(regBody));
  const { partnerId, locationId, profileId } = regBody;

  await supabaseAdmin.auth.admin.updateUserById(profileId, { email_confirm: true });
  const { data: ownerSession, error: signInErr } = await supabaseAnon.auth.signInWithPassword({ email: OWNER_EMAIL, password: OWNER_PASSWORD });
  check('Owner sign-in succeeds', !signInErr, signInErr?.message);
  const ownerAuth = { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerSession.session.access_token}` };
  const idempotentOwnerAuth = () => ({ ...ownerAuth, 'Idempotency-Key': crypto.randomUUID() });

  await fetch(`${APP_URL}/api/business/locations/${locationId}/profile`, {
    method: 'PATCH', headers: ownerAuth,
    body: JSON.stringify({ description_nl: 'Een geweldige lokale winkel.', description_en: 'A great local shop.' }),
  });

  const onboardingGiftRes = await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts`, {
    method: 'POST', headers: ownerAuth,
    body: JSON.stringify({ title_nl: '[SMOKE TEST] Onboarding Cadeau', title_en: '[SMOKE TEST] Onboarding Gift', category: 'eat_drink', type: 'value', value_cents: 2500, price_cents: 2500 }),
  });
  const onboardingGift = await onboardingGiftRes.json();
  const onboardingGiftId = onboardingGift.id;

  const submitRes = await fetch(`${APP_URL}/api/business/onboarding/submit`, { method: 'POST', headers: ownerAuth });
  check('Submit for review succeeds', submitRes.status === 200, await submitRes.text());

  const adminHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
  const { data: adminUser } = await supabaseAdmin.from('admin_users').insert({ email: ADMIN_EMAIL, password_hash: adminHash }).select().single();
  const adminLoginRes = await fetch(`${APP_URL}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }) });
  const adminLoginBody = await adminLoginRes.json();
  const adminAuth = { 'Content-Type': 'application/json', Authorization: `Bearer ${adminLoginBody.token}` };

  await fetch(`${APP_URL}/api/admin/partners/${partnerId}/verification`, { method: 'PATCH', headers: adminAuth, body: JSON.stringify({ phone_verified: true }) });
  await fetch(`${APP_URL}/api/admin/partners/${partnerId}/approve`, { method: 'POST', headers: adminAuth });

  const planRes = await fetch(`${APP_URL}/api/business/subscription/select-plan`, { method: 'POST', headers: ownerAuth, body: JSON.stringify({ plan_type: 'day_one' }) });
  const planBody = await planRes.json();
  const mollieClientModule = await import('../lib/mollie.js');
  const mollieClient = mollieClientModule.default;
  const paymentsList = await mollieClient.payments.page({ limit: 5 });
  const ourPayment = paymentsList.find((p) => p.metadata?.partnerId === partnerId);
  await handleLgSubscriptionWebhook({ status: 'paid', metadata: ourPayment.metadata, molliePaymentId: ourPayment.id });

  // Track 03+04, TASK 1 rework (this script predates it, fixed here per
  // TASK 7's own "re-run as regression baseline" ask) — payment alone no
  // longer goes straight to LIVE; it lands on paid_awaiting_activation, and
  // a separate, real admin Confirm Go Live call is what actually publishes
  // the onboarding Gift / flips the business live. Not a change to THIS
  // script's own subject matter (the per-Gift review model) — just
  // catching this script up to the real current pipeline so it's a
  // meaningful regression baseline again, not a false failure.
  const { data: partnerAwaitingActivation } = await supabaseAdmin.from('partners').select('onboarding_status').eq('id', partnerId).maybeSingle();
  check('Payment lands the business on paid_awaiting_activation (Tracks 03+04 rework)', partnerAwaitingActivation?.onboarding_status === 'paid_awaiting_activation', partnerAwaitingActivation?.onboarding_status);

  const goLiveRes = await fetch(`${APP_URL}/api/admin/partners/${partnerId}/confirm-go-live`, { method: 'POST', headers: adminAuth });
  check('Confirm Go Live succeeds', goLiveRes.status === 200, await goLiveRes.text());

  const { data: partnerAfter } = await supabaseAdmin.from('partners').select('onboarding_status').eq('id', partnerId).maybeSingle();
  check('Business is now LIVE', partnerAfter?.onboarding_status === 'live', partnerAfter?.onboarding_status);

  const { data: onboardingGiftAfter } = await supabaseAdmin.from('gifts').select('status').eq('id', onboardingGiftId).maybeSingle();
  check('The onboarding Gift was published (via Confirm Go Live), untouched by this task', onboardingGiftAfter?.status === 'published', onboardingGiftAfter?.status);

  // ── Part A: a real, non-onboarding Gift is blocked from going straight to published ──
  console.log('\n── Part A: draft -> published for a NON-onboarding Gift, already-LIVE business ──');
  const gift2Res = await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts`, {
    method: 'POST', headers: ownerAuth,
    body: JSON.stringify({ title_nl: '[SMOKE TEST] Tweede Cadeau', title_en: '[SMOKE TEST] Second Gift', category: 'eat_drink', type: 'offer', price_cents: 1000, offer_conditions_en: 'One per visit.' }),
  });
  const gift2 = await gift2Res.json();
  check('Second Gift created (draft)', gift2Res.status === 201 && gift2.status === 'draft', JSON.stringify(gift2));

  const publish2Res = await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts/${gift2.id}/publish`, { method: 'POST', headers: idempotentOwnerAuth() });
  const publish2Body = await publish2Res.json();
  check('Publish response is the new "pending_review" shape, not a plain gift object', publish2Body.status === 'pending_review' && !!publish2Body.review_request, JSON.stringify(publish2Body));
  check('Publish response gift stays draft', publish2Body.gift?.status === 'draft');

  const { data: gift2AfterPublish } = await supabaseAdmin.from('gifts').select('status').eq('id', gift2.id).maybeSingle();
  check('DB confirms: gifts.status is STILL draft (never flipped to published)', gift2AfterPublish?.status === 'draft', gift2AfterPublish?.status);

  const { data: reviewRows1 } = await supabaseAdmin.from('gift_review_requests').select('*').eq('gift_id', gift2.id);
  check('DB confirms: exactly one real gift_review_requests row, status=pending', reviewRows1?.length === 1 && reviewRows1[0].status === 'pending', JSON.stringify(reviewRows1));
  check('The review row has the real partner_id/location_id', reviewRows1[0].partner_id === partnerId && reviewRows1[0].location_id === locationId);

  // ── Idempotency: re-clicking Publish must not create a duplicate row ──
  console.log('\n── Idempotency: re-publish on a Gift with an existing pending request ──');
  const publish2AgainRes = await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts/${gift2.id}/publish`, { method: 'POST', headers: idempotentOwnerAuth() });
  const publish2AgainBody = await publish2AgainRes.json();
  check('Re-publish returns the SAME review request (already_pending=true)', publish2AgainBody.already_pending === true && publish2AgainBody.review_request?.id === reviewRows1[0].id, JSON.stringify(publish2AgainBody));

  const { data: reviewRowsAfterRetry } = await supabaseAdmin.from('gift_review_requests').select('id').eq('gift_id', gift2.id);
  check('DB confirms: still exactly ONE row (no duplicate created)', reviewRowsAfterRetry?.length === 1, reviewRowsAfterRetry?.length);

  // ── Admin approve, via the real new endpoints ──────────────────────────
  console.log('\n── Admin approves the pending Gift review ──');
  const queueRes = await fetch(`${APP_URL}/api/admin/lg/gift-reviews?status=pending`, { headers: adminAuth });
  const queueBody = await queueRes.json();
  const queuedReview = queueBody.reviews?.find((r) => r.gift_id === gift2.id);
  check('The real pending request appears in the admin queue with real Gift details', !!queuedReview && queuedReview.gift?.title_en === '[SMOKE TEST] Second Gift', JSON.stringify(queuedReview));

  const approveRes = await fetch(`${APP_URL}/api/admin/lg/gift-reviews/${reviewRows1[0].id}/approve`, { method: 'POST', headers: adminAuth });
  const approveBody = await approveRes.json();
  check('Approve succeeds, review row -> approved', approveRes.status === 200 && approveBody.status === 'approved', JSON.stringify(approveBody));
  check('resolved_by/resolved_at are set on the real admin', approveBody.resolved_by === adminUser.id && !!approveBody.resolved_at);

  const { data: gift2AfterApprove } = await supabaseAdmin.from('gifts').select('status').eq('id', gift2.id).maybeSingle();
  check('DB confirms: gifts.status genuinely flipped to published', gift2AfterApprove?.status === 'published', gift2AfterApprove?.status);

  // Onboarding Admin (Track 04, TASK 6) — closes a real, confirmed gap:
  // this action previously wrote no audit_events row at all.
  const { data: approveAuditRow } = await supabaseAdmin.from('audit_events').select('*').eq('entity_id', reviewRows1[0].id).eq('action', 'gift_review_approved').maybeSingle();
  check('A real gift_review_approved audit_events row now exists', !!approveAuditRow && approveAuditRow.partner_id === partnerId && approveAuditRow.actor_type === 'admin', JSON.stringify(approveAuditRow));

  // ── Regression: paused -> published is STILL immediate, no review ─────
  console.log('\n── Regression: paused -> published (resuming an already-approved Gift) is still self-service ──');
  const pauseRes = await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts/${gift2.id}/pause`, { method: 'POST', headers: idempotentOwnerAuth() });
  check('Pause succeeds', pauseRes.status === 200);

  const resumeRes = await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts/${gift2.id}/publish`, { method: 'POST', headers: idempotentOwnerAuth() });
  const resumeBody = await resumeRes.json();
  check('Resume (paused -> published) returns the PLAIN gift shape, not pending_review', resumeBody.status !== 'pending_review' && resumeBody.status === 'published', JSON.stringify(resumeBody));

  const { data: reviewRowsAfterResume } = await supabaseAdmin.from('gift_review_requests').select('id').eq('gift_id', gift2.id);
  check('No NEW review request was created by the paused->published resume (still exactly 1 total)', reviewRowsAfterResume?.length === 1, reviewRowsAfterResume?.length);

  // ── Part B/C: a real reject, with a note, surfaced to the merchant ────
  console.log('\n── A real reject: note surfaces on the merchant\'s own Gift pages ──');
  const gift3Res = await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts`, {
    method: 'POST', headers: ownerAuth,
    body: JSON.stringify({ title_nl: '[SMOKE TEST] Derde Cadeau', title_en: '[SMOKE TEST] Third Gift', category: 'eat_drink', type: 'value', value_cents: 500, price_cents: 500 }),
  });
  const gift3 = await gift3Res.json();
  await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts/${gift3.id}/publish`, { method: 'POST', headers: idempotentOwnerAuth() });

  const rejectNoNoteRes = await fetch(`${APP_URL}/api/admin/lg/gift-reviews/nonexistent-id/reject`, { method: 'POST', headers: adminAuth, body: JSON.stringify({}) });
  check('Reject without a note is rejected (400, note_required)', rejectNoNoteRes.status === 400);

  const { data: reviewRows3 } = await supabaseAdmin.from('gift_review_requests').select('*').eq('gift_id', gift3.id).eq('status', 'pending');
  const REJECT_NOTE = '[SMOKE TEST] Please add a more detailed description.';
  const rejectRes = await fetch(`${APP_URL}/api/admin/lg/gift-reviews/${reviewRows3[0].id}/reject`, { method: 'POST', headers: adminAuth, body: JSON.stringify({ note: REJECT_NOTE }) });
  const rejectBody = await rejectRes.json();
  check('Reject succeeds, review row -> rejected with the real note', rejectRes.status === 200 && rejectBody.status === 'rejected' && rejectBody.note === REJECT_NOTE, JSON.stringify(rejectBody));

  const { data: gift3AfterReject } = await supabaseAdmin.from('gifts').select('status').eq('id', gift3.id).maybeSingle();
  check('DB confirms: the Gift stays draft after rejection', gift3AfterReject?.status === 'draft', gift3AfterReject?.status);

  // Onboarding Admin (Track 04, TASK 6) — same audit-gap fix, reject side.
  const { data: rejectAuditRow } = await supabaseAdmin.from('audit_events').select('*').eq('entity_id', reviewRows3[0].id).eq('action', 'gift_review_rejected').maybeSingle();
  check('A real gift_review_rejected audit_events row now exists, with the real reason', !!rejectAuditRow && rejectAuditRow.reason === REJECT_NOTE, JSON.stringify(rejectAuditRow));

  // Real, decisive proof: the merchant's OWN Gift Detail endpoint shows it.
  const gift3DetailRes = await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts/${gift3.id}`, { headers: ownerAuth });
  const gift3Detail = await gift3DetailRes.json();
  check('The merchant\'s own GET .../gifts/:id shows review_request.status=rejected with the real note', gift3Detail.review_request?.status === 'rejected' && gift3Detail.review_request?.note === REJECT_NOTE, JSON.stringify(gift3Detail.review_request));

  const listRes = await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts`, { headers: ownerAuth });
  const listBody = await listRes.json();
  const gift3InList = listBody.gifts?.find((g) => g.id === gift3.id);
  check('The merchant\'s own GET .../gifts (list) also shows the rejected review_request', gift3InList?.review_request?.status === 'rejected');

  // ── Resubmit after rejection: a FRESH row, not reopening the old one ──
  console.log('\n── Resubmit after rejection creates a FRESH review request ──');
  const resubmitRes = await fetch(`${APP_URL}/api/business/locations/${locationId}/lg/gifts/${gift3.id}/publish`, { method: 'POST', headers: idempotentOwnerAuth() });
  const resubmitBody = await resubmitRes.json();
  check('Resubmit succeeds, returns pending_review again', resubmitBody.status === 'pending_review');
  check('The resubmit is a NEW row, not the same rejected one', resubmitBody.review_request?.id !== reviewRows3[0].id);

  const { data: allReviewRowsForGift3 } = await supabaseAdmin.from('gift_review_requests').select('id, status').eq('gift_id', gift3.id).order('requested_at', { ascending: true });
  check('DB confirms 2 total rows for this Gift (1 rejected, 1 pending) — a real audit trail, not an overwrite', allReviewRowsForGift3?.length === 2 && allReviewRowsForGift3[0].status === 'rejected' && allReviewRowsForGift3[1].status === 'pending', JSON.stringify(allReviewRowsForGift3));

  // ── Cleanup ──────────────────────────────────────────────────────────
  console.log('\n── Cleanup ──');
  await supabaseAdmin.from('gift_review_requests').delete().in('gift_id', [gift2.id, gift3.id]);
  await supabaseAdmin.from('gifts').delete().in('id', [onboardingGiftId, gift2.id, gift3.id]);
  await supabaseAdmin.from('business_capabilities').delete().eq('partner_id', partnerId);
  await supabaseAdmin.from('lg_subscriptions').delete().eq('partner_id', partnerId);
  await supabaseAdmin.from('lg_billing_invoices').delete().eq('partner_id', partnerId);
  await supabaseAdmin.from('locations').delete().eq('id', locationId);
  await supabaseAdmin.from('partners').delete().eq('id', partnerId);
  const { data: profile } = await supabaseAdmin.from('profiles').select('id').eq('email', OWNER_EMAIL).maybeSingle();
  if (profile) { await supabaseAdmin.from('profiles').delete().eq('id', profile.id); await supabaseAdmin.auth.admin.deleteUser(profile.id).catch(() => {}); }
  await supabaseAdmin.from('admin_users').delete().eq('id', adminUser.id);
  console.log('Cleaned up test data.');

  console.log(`\n${passed} passed, ${failed} failed\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('FATAL:', err);
  process.exit(1);
});
