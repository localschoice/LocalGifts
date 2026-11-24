/**
 * Verifies the remaining LG Card pieces not covered by verify-lg-card-e2e.mjs:
 * payout batching (cross-business), claim flow, My Cards list, admin
 * denomination management, and business "Accept LG Card" toggle. Calls the
 * real service functions directly against the real DB (same technique as
 * the admin point5 scripts) rather than standing up JWT sessions for three
 * separate apps.
 *
 * Usage: node scripts/verify-lg-card-full-stack.mjs
 */
import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { redeemLgCard, claimLgCard, listMyCards, getMyCardById } from '../services/lg.card.service.js';
import { insertLgCardInstance } from '../services/lg.card.service.js';
import { updateLgCardSettings, getLocationById } from '../services/business.lg.service.js';
import { updateDenomination, listDenominations, getCardDetail } from '../services/admin.lgCard.service.js';
import { createLgPayoutBatch, cancelLgBatch } from '../services/admin.lgPayouts.service.js';
import { getCanonicalLgFinancialOverview } from '../services/lg.financial.service.js';

const RUN_ID = Date.now();
const results = [];
const check = (label, pass, extra = '') => {
  results.push({ label, pass });
  console.log(`${pass ? 'PASS' : 'FAIL'} — ${label}${extra ? ' — ' + extra : ''}`);
};

async function main() {
  // ── Setup: a partner + a location + a confirmed customer ────────────────
  const { data: partner, error: partnerErr } = await supabaseAdmin
    .from('partners').insert({ name: `[SMOKE TEST] LG Card FS ${RUN_ID}`, email: `delivered+lgcardfs-${RUN_ID}@resend.dev`, onboarding_status: 'live', referral_code: `lgcardfs${RUN_ID}`, dashboard_token: crypto.randomBytes(32).toString('hex') }).select().single();
  if (partnerErr) throw partnerErr;

  const { data: location, error: locErr } = await supabaseAdmin.from('locations').insert({
    partner_id: partner.id, name: `[SMOKE TEST] LG Card FS Loc ${RUN_ID}`, slug: `smoke-test-lgcardfs-${RUN_ID}`,
    category: 'Bar & Café', description_nl: 'Test.', description_en: 'Test.', address: 'Test Street 1', active: true,
    scan_token: crypto.randomBytes(32).toString('hex'),
  }).select().single();
  if (locErr) throw locErr;

  const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email: `delivered+lgcardfs-customer-${RUN_ID}@resend.dev`, password: `SmokeTest!${RUN_ID}`, email_confirm: true,
  });
  if (authErr) throw authErr;
  await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, name: '[SMOKE TEST] FS Customer', email: authUser.user.email, locale: 'en' });
  const customerId = authUser.user.id;

  // ── 1. Business toggle ───────────────────────────────────────────────────
  const before = await getLocationById(location.id);
  check('location defaults accepts_lg_card=true', before.accepts_lg_card === true);

  await updateLgCardSettings(location.id, false);
  const afterOff = await getLocationById(location.id);
  check('business can turn OFF accepts_lg_card', afterOff.accepts_lg_card === false);

  await updateLgCardSettings(location.id, true);
  const afterOn = await getLocationById(location.id);
  check('business can turn back ON accepts_lg_card', afterOn.accepts_lg_card === true);

  // ── 2. Admin denomination management ─────────────────────────────────────
  const denomsBefore = await listDenominations();
  const target = denomsBefore.find((d) => d.value_cents === 2500);
  const originalPrice = target.price_cents;

  await updateDenomination(2500, { priceCents: 2300 }, null); // simulate a promo
  const denomsAfterPromo = await listDenominations();
  check('admin can set a sale price different from face value', denomsAfterPromo.find((d) => d.value_cents === 2500).price_cents === 2300);

  await updateDenomination(2500, { priceCents: originalPrice }, null); // revert
  const denomsReverted = await listDenominations();
  check('denomination price reverted cleanly', denomsReverted.find((d) => d.value_cents === 2500).price_cents === originalPrice);

  // ── 3. Create a real card (bypassing full checkout — direct insert, same
  //      as the webhook would do) for the claim/My Cards/payout checks ──────
  const card = await insertLgCardInstance({
    intent: {
      id: null, buyer_email: `delivered+lgcardfs-buyer-${RUN_ID}@resend.dev`, buyer_name: '[SMOKE TEST] FS Buyer',
      buyer_profile_id: null, is_gift: true, recipient_name: '[SMOKE TEST] FS Recipient',
      recipient_email: `delivered+lgcardfs-recipient-${RUN_ID}@resend.dev`, personal_message: 'Enjoy!',
      delivery_mode: 'now', scheduled_at: null, amount_cents: 2500,
    },
    denomination: { value_cents: 2500 },
    paymentRowId: null,
  });
  check('card created for claim/payout tests', !!card.id, card.id);

  // ── 4. Claim flow ─────────────────────────────────────────────────────────
  const claim1 = await claimLgCard(card.secure_token, customerId);
  check('claimLgCard succeeds on first claim', claim1.outcome === 'claimed', JSON.stringify(claim1));

  const claim2 = await claimLgCard(card.secure_token, customerId);
  check('claiming again (same account) is idempotent', claim2.outcome === 'already_claimed_by_you');

  const { data: otherUser } = await supabaseAdmin.auth.admin.createUser({
    email: `delivered+lgcardfs-other-${RUN_ID}@resend.dev`, password: `SmokeTest!${RUN_ID}`, email_confirm: true,
  });
  const claim3 = await claimLgCard(card.secure_token, otherUser.user.id);
  check('claiming from a DIFFERENT account is rejected', claim3.outcome === 'claimed_by_another_account');

  // ── 5. My Cards list + detail ────────────────────────────────────────────
  const myCards = await listMyCards(customerId, { tab: 'active' });
  check('claimed card appears in My Cards (active)', myCards.items.some((i) => i.id === card.id), `total=${myCards.total}`);

  const myCardDetail = await getMyCardById(card.id, customerId);
  check('My Card detail returns full ledger shape', myCardDetail && 'total_redeemed_cents' in myCardDetail && 'redemptions' in myCardDetail);

  const notOwnerDetail = await getMyCardById(card.id, otherUser.user.id);
  check('a non-owner cannot read the card detail', notOwnerDetail === null);

  // ── 6. Redeem at the test location, then verify payout batching ─────────
  const redeem = await redeemLgCard({ gift_id_public: card.gift_id_public, amount_cents: 1000, location: { id: location.id, active: true, accepts_lg_card: true }, device: 'fullstack-smoketest' });
  check('redemption succeeds', redeem.result === 'success', JSON.stringify(redeem));

  const myCardsUsed = await listMyCards(customerId, { tab: 'active' }); // still active (partially redeemed)
  check('card still shows in active tab after partial redemption', myCardsUsed.items.some((i) => i.id === card.id));

  // Admin ledger view (via admin.lgCard.service.js — the same function the admin page calls).
  const adminLedger = await getCardDetail(card.id);
  check('admin ledger reflects the redemption', adminLedger.total_redeemed_cents === 1000 && adminLedger.redemptions.length === 1);

  // ── 7. Payout: give this partner verified payout details, create a batch ─
  await supabaseAdmin.from('partner_payout_details').insert({
    partner_id: partner.id, account_holder_name: '[SMOKE TEST] FS', iban: 'NL91ABNA0417164300', bank_name: 'Test Bank', verification_status: 'verified', verified_at: new Date().toISOString(),
  });

  const metricsBefore = await getCanonicalLgFinancialOverview({ partnerId: partner.id });
  check('canonical financial overview includes card payable', metricsBefore.payable_gross_cents === 1000, `payable_gross_cents=${metricsBefore.payable_gross_cents}`);

  const batch = await createLgPayoutBatch(partner.id, null);
  check('payout batch created covering the card redemption', batch.gross_cents === 1000, JSON.stringify({ gross: batch.gross_cents, payable: batch.payable_cents }));

  const { data: batchCardRows } = await supabaseAdmin.from('lg_payout_batch_card_redemptions').select('*').eq('batch_id', batch.id);
  check('batch locked exactly 1 card redemption row', batchCardRows.length === 1);

  const metricsAfterBatch = await getCanonicalLgFinancialOverview({ partnerId: partner.id });
  check('payable drops to 0 once batched (not double-counted)', metricsAfterBatch.payable_gross_cents === 0, `payable_gross_cents=${metricsAfterBatch.payable_gross_cents}`);
  check('pending_payout now reflects the batched amount', metricsAfterBatch.pending_payout_cents === 1000, `pending=${metricsAfterBatch.pending_payout_cents}`);

  // Cancel the batch — redemption should become payable again.
  await cancelLgBatch(batch.id);
  const { data: batchCardRowsAfterCancel } = await supabaseAdmin.from('lg_payout_batch_card_redemptions').select('*').eq('batch_id', batch.id);
  check('cancelling the batch frees the card redemption row', batchCardRowsAfterCancel.length === 0);

  const metricsAfterCancel = await getCanonicalLgFinancialOverview({ partnerId: partner.id });
  check('payable is restored after cancelling the batch', metricsAfterCancel.payable_gross_cents === 1000, `payable_gross_cents=${metricsAfterCancel.payable_gross_cents}`);

  const passed = results.filter((r) => r.pass).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  if (passed !== results.length) process.exit(1);
}

main().catch((err) => {
  console.error('Script error:', err);
  process.exit(1);
});
