/**
 * services/admin.partners.service.js
 *
 * Data layer for admin partner management endpoints.
 * All queries use the service role client (bypasses RLS).
 *
 * Exports:
 *   createPartner(opts)          → insert new partner, return full record
 *   getAdminPartners(opts)       → list all partners with optional active filter
 *   getAdminPartnerById(id)      → full partner detail with referral history
 *   togglePartnerActive(id)      → flip active boolean, return { id, active }
 */

import { computeAccessActive } from './lg.subscription.service.js';
import { startTermAtGoLive } from './lg.subscriptionRenewal.service.js';
import { confirmGiftTranslations } from './giftTranslation.service.js';
import crypto from 'crypto';
import { nanoid } from 'nanoid';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { logAuditEvent } from './audit.service.js';
import { AUDIT_ACTION, ENTITY_TYPE, ACTOR_TYPE } from '../constants/auditEvents.js';
import { validateGiftForPublish } from '../constants/localgifts.js';
import { isReferenceValueVerified } from '../constants/voucher.js';
import { LG_SUBSCRIPTION_STATUS } from '../constants/lgSubscriptions.js';
import { hasFiniteCoordinates } from './lg.give.service.js';
import { REVIEW_LOCATION_FIELDS, REVIEW_GIFT_FIELDS, buildOnboardingSnapshot, LOCKED_ONBOARDING_STATUSES } from './business.onboarding.service.js';
import {
  OFFER_FREE_MONTHS, createOfferVersion, discardOfferVersion, getCurrentOffer, isSelectedOffer, logOfferAssigned, presentOffer, settleOpenAttempts,
} from './selectedPartnerOffer.service.js';
import { queueOfferEmail } from './selectedPartnerEmails.service.js';
import { notifyOnboardingEvent } from './onboardingNotifications.service.js';
import { getPayoutDetails } from './payout.service.js';
import { connectSwitchActive } from '../lib/mollieAccounts.js';
import { getStatus as getMollieStatus } from './mollieConnect.service.js';
import { assertGiftClassified } from './giftClassification.service.js';

const PARTNER_FIELDS = `
  id,
  name,
  email,
  referral_code,
  dashboard_token,
  total_referrals,
  active,
  status,
  created_at,
  onboarding_status,
  phone_verified,
  in_person_verified,
  verification_note,
  changes_requested_note,
  submitted_at,
  reviewed_by,
  reviewed_at,
  onboarding_gift_id,
  locale
`;

// ─── Create ───────────────────────────────────────────────────────────────────

/**
 * @param {{ name: string, email: string }} opts
 * @returns {Promise<object>} inserted partner row + referral_link
 */
export async function createPartner({ name, email }) {
  const referral_code   = nanoid(10);
  const dashboard_token = crypto.randomBytes(32).toString('hex');
  const referral_link   = `${process.env.APP_URL}/ref/partner/${referral_code}`;

  const { data, error } = await supabaseAdmin
    .from('partners')
    .insert({ name, email, referral_code, dashboard_token })
    .select(PARTNER_FIELDS)
    .single();

  if (error) throw error;

  return { ...data, referral_link };
}

// ─── List ─────────────────────────────────────────────────────────────────────

/**
 * @param {{ active?: boolean, onboardingStatus?: string }} opts
 * @returns {Promise<object[]>}
 */
export async function getAdminPartners({ active, onboardingStatus } = {}) {
  let query = supabaseAdmin
    .from('partners')
    .select(PARTNER_FIELDS)
    .order('created_at', { ascending: false });

  if (active !== undefined) {
    query = query.eq('active', active);
  }
  // TASK 36 (Phase 8, part 2) — mirrors the `active` filter's exact pattern
  // above, so the admin UI can query e.g. `in_review` (the real review
  // queue) without a new endpoint.
  if (onboardingStatus) {
    query = query.eq('onboarding_status', onboardingStatus);
  }

  const { data, error } = await query;
  if (error) throw error;

  return (data ?? []).map((p) => ({
    ...p,
    referral_link: `${process.env.APP_URL}/ref/partner/${p.referral_code}`,
  }));
}

// ─── Single partner detail ────────────────────────────────────────────────────

/**
 * @param {string} id - partners.id (uuid)
 * @returns {Promise<object|null>}
 */
export async function getAdminPartnerById(id) {
  const { data: partner, error: pErr } = await supabaseAdmin
    .from('partners')
    .select(PARTNER_FIELDS)
    .eq('id', id)
    .maybeSingle();

  if (pErr) throw pErr;
  if (!partner) return null;

  // Reward rows + linked locations in parallel
  const [{ data: rewardRows, error: rErr }, { data: locationRows, error: lErr }] = await Promise.all([
    supabaseAdmin
      .from('rewards')
      .select(`
        reward_amount,
        status,
        created_at,
        passes ( pass_id, pass_type )
      `)
      .eq('referrer_id', id)
      .eq('referral_type', 'vendor')
      .order('created_at', { ascending: false }),
    supabaseAdmin
      .from('locations')
      .select('id, name, slug, city:cities(name), category, active, scan_token')
      .eq('partner_id', id)
      .order('name', { ascending: true }),
  ]);

  if (rErr) throw rErr;
  if (lErr) throw lErr;

  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
  const locations   = (locationRows ?? []).map((loc) => ({
    ...loc,
    city: loc.city?.name ?? null,
    claim_url: loc.scan_token ? `${frontendUrl}/claim/${loc.scan_token}` : null,
  }));

  // TASK 36 (Phase 8, part 2) — an admin reviewing "business + first Gift
  // together" (TASK 37's own framing) needs to see both in one screen, not
  // click through separately. Fetches the FULL location profile fields
  // TASK 35's own submitForReview() actually validates (description_nl/en,
  // category, address) — not just the summary shape the existing
  // `locations` list above already has — plus the specific onboarding_gift_id
  // row, since a business may have created/published other Gifts since
  // onboarding that are NOT the one under review.
  let onboardingLocation = null;
  let onboardingGift = null;
  if (partner.onboarding_status && partner.onboarding_status !== 'live') {
    const [{ data: locProfile, error: locProfileErr }, giftResult] = await Promise.all([
      supabaseAdmin
        .from('locations')
        .select('id, name, kvk_number, category, description_nl, description_en, address, contact, coordinates, active')
        .eq('partner_id', id)
        .maybeSingle(),
      partner.onboarding_gift_id
        ? supabaseAdmin
            .from('gifts')
            .select('id, type, title_nl, title_en, description_nl, description_en, category, price_cents, value_cents, reference_value_cents, reference_value_verified_at, offer_conditions_nl, offer_conditions_en, status, image_url')
            .eq('id', partner.onboarding_gift_id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);
    if (locProfileErr) throw locProfileErr;
    if (giftResult.error) throw giftResult.error;
    onboardingLocation = locProfile;
    onboardingGift = giftResult.data;
  }

  const rows = rewardRows ?? [];
  const round2 = (n) => Math.round(n * 100) / 100;

  // Aggregations
  const statusTotals   = { Pending: 0, Approved: 0, Paid: 0, Invalid: 0 };
  const earningsByType = { '3days': 0, '3weeks': 0, '3months': 0, '1year': 0 };
  let totalRewards = 0;

  // referrals_by_month: last 12 months, non-Invalid counts
  const twelveMonthsAgo = new Date();
  twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - 11);
  twelveMonthsAgo.setDate(1);
  twelveMonthsAgo.setHours(0, 0, 0, 0);
  const monthCounts = {};

  for (const r of rows) {
    const amount = Number(r.reward_amount);
    statusTotals[r.status] = (statusTotals[r.status] ?? 0) + amount;

    if (r.status !== 'Invalid') {
      totalRewards += amount;
      const pt = r.passes?.pass_type;
      if (pt && earningsByType[pt] !== undefined) earningsByType[pt] += amount;

      const d = new Date(r.created_at);
      if (d >= twelveMonthsAgo) {
        const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        monthCounts[month] = (monthCounts[month] ?? 0) + 1;
      }
    }
  }

  // Build sorted referrals_by_month array (oldest → newest, all 12 months)
  const referrals_by_month = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date();
    d.setMonth(d.getMonth() - i);
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    referrals_by_month.push({ month, count: monthCounts[month] ?? 0 });
  }

  // Referral history: one entry per reward row
  const referral_history = rows.map((r) => ({
    pass_id:       r.passes?.pass_id   ?? null,
    pass_type:     r.passes?.pass_type ?? null,
    reward_amount: round2(Number(r.reward_amount)),
    status:        r.status,
    pass_code:     r.passes?.pass_id   ?? null,
    created_at:    r.created_at,
  }));

  return {
    ...partner,
    referral_link: `${process.env.APP_URL}/ref/partner/${partner.referral_code}`,
    locations,
    onboarding_location: onboardingLocation,
    onboarding_gift: onboardingGift,
    total_rewards: round2(totalRewards),
    rewards_by_status: {
      Pending:  round2(statusTotals.Pending),
      Approved: round2(statusTotals.Approved),
      Paid:     round2(statusTotals.Paid),
      Invalid:  round2(statusTotals.Invalid),
    },
    earnings_by_pass_type: {
      '3days':   round2(earningsByType['3days']),
      '3weeks':  round2(earningsByType['3weeks']),
      '3months': round2(earningsByType['3months']),
      '1year':   round2(earningsByType['1year']),
    },
    referrals_by_month,
    referral_history,
  };
}

// ─── Invite issuance ───────────────────────────────────────────────────────────

/**
 * Generates a fresh 7-day set-password invite token for a partner and emails
 * it via Resend. Used on partner creation and for a manual "resend invite".
 *
 * @param {string} id - partners.id (uuid)
 * @throws {Error} 'PARTNER_NOT_FOUND' when id is unknown
 */
export async function createAndSendPartnerInvite(id) {
  const { sendPartnerInviteEmail } = await import('../lib/email.js');

  const { data: partner, error } = await supabaseAdmin
    .from('partners')
    .select('id, name, email')
    .eq('id', id)
    .maybeSingle();

  if (error) throw error;
  if (!partner) throw new Error('PARTNER_NOT_FOUND');

  const token     = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  const { error: inviteError } = await supabaseAdmin
    .from('partner_invites')
    .insert({ partner_id: id, token_hash: tokenHash, expires_at: expiresAt });

  if (inviteError) throw inviteError;

  const adminAppUrl = process.env.ADMIN_APP_URL || 'http://localhost:3000';
  const inviteLink  = `${adminAppUrl}/business/set-password?token=${token}`;

  return sendPartnerInviteEmail({ to: partner.email, name: partner.name, inviteLink });
}

// ─── Send dashboard email ─────────────────────────────────────────────────────

/**
 * Fetches partner by id, generates a dashboard_token if missing (backfill),
 * then fires the partner dashboard email.
 *
 * @param {string} id - partners.id (uuid)
 * @throws {Error} 'PARTNER_NOT_FOUND' when id is unknown
 */
export async function sendPartnerDashboardEmailById(id) {
  const { sendPartnerDashboardEmail } = await import('../lib/email.js');

  const { data: partner, error } = await supabaseAdmin
    .from('partners')
    .select('id, name, email, dashboard_token')
    .eq('id', id)
    .maybeSingle();

  if (error) throw error;
  if (!partner) throw new Error('PARTNER_NOT_FOUND');

  // Backfill: generate token if the row predates the migration
  if (!partner.dashboard_token) {
    const dashboard_token = crypto.randomBytes(32).toString('hex');
    await supabaseAdmin.from('partners').update({ dashboard_token }).eq('id', id);
    partner.dashboard_token = dashboard_token;
  }

  // Fetch locations linked to this partner so we can include their scan URLs
  const { data: locationRows } = await supabaseAdmin
    .from('locations')
    .select('id, name, scan_token')
    .eq('partner_id', id)
    .eq('active', true)
    .order('name', { ascending: true });

  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
  const locations   = (locationRows ?? [])
    .filter((loc) => loc.scan_token)
    .map((loc) => ({
      name:       loc.name,
      scan_token: loc.scan_token,
      scan_url:   `${frontendUrl}/scan/${loc.scan_token}`,
      claim_url:  `${frontendUrl}/claim/${loc.scan_token}`,
    }));

  return sendPartnerDashboardEmail({
    to:              partner.email,
    name:            partner.name,
    dashboard_token: partner.dashboard_token,
    locations,
  });
}

// ─── Toggle active ────────────────────────────────────────────────────────────

/**
 * @param {string} id
 * @returns {Promise<{ id: string, active: boolean }>}
 */
export async function togglePartnerActive(id) {
  // Read current value, then flip
  const { data: current, error: rErr } = await supabaseAdmin
    .from('partners')
    .select('active')
    .eq('id', id)
    .maybeSingle();

  if (rErr) throw rErr;
  if (!current) return null;

  const { data, error } = await supabaseAdmin
    .from('partners')
    .update({ active: !current.active })
    .eq('id', id)
    .select('id, active')
    .single();

  if (error) throw error;
  return data;
}

// ─── TASK 36 (Phase 8, part 2) — admin onboarding-review actions ─────────────
// The admin-initiated half of the state machine TASK 35's migration
// introduced the schema for. See the Phase 8 onboarding design notes for the full
// diagram. TASK 35 already built DRAFT/CHANGES_REQUIRED → IN_REVIEW
// (business self-service, business.onboarding.service.js:submitForReview).
// This section builds every ADMIN-initiated transition. Nothing here ever
// sets 'live' (TASK 38's job, payment-triggered) or touches
// business_capabilities (also TASK 38 — see business.onboarding.service.js's
// own doc comment on why that grant belongs at the LIVE transition, not
// here).

/**
 * PATCH .../verification — a free save, independent of any status
 * transition. An admin can tick "Phone verified"/"In-person verified" or
 * jot a note without committing to Approve/Reject yet.
 *
 * @param {string} id
 * @param {{ phone_verified?: boolean, in_person_verified?: boolean, verification_note?: string }} fields
 * @returns {Promise<object|null>} the updated fields, or null if nothing valid was provided
 */
export async function updatePartnerVerification(id, fields = {}) {
  const patch = {};
  if (typeof fields.phone_verified === 'boolean') patch.phone_verified = fields.phone_verified;
  if (typeof fields.in_person_verified === 'boolean') patch.in_person_verified = fields.in_person_verified;
  if (typeof fields.verification_note === 'string') patch.verification_note = fields.verification_note;

  if (Object.keys(patch).length === 0) return null;

  // Pre-launch 50-point check #8 fix — `verification_verified_at` is the
  // real anchor `checkGiftReviewGate` needs to decide "has this business's
  // verification gone stale". Stamped whenever EITHER flag is actively
  // being turned on here (not just "is true in the patch" — ticking the
  // box IS the verification act, so an admin re-confirming an already-true
  // flag by saving the form again should refresh it too, same as a renewal).
  if (patch.phone_verified === true || patch.in_person_verified === true) {
    patch.verification_verified_at = new Date().toISOString();
  }

  const { data, error } = await supabaseAdmin
    .from('partners')
    .update(patch)
    .eq('id', id)
    .select('id, phone_verified, in_person_verified, verification_note, verification_verified_at')
    .maybeSingle();

  if (error) throw error;
  return data;
}

/**
 * Client doc "LG - Review" point 4 ("Main language must control the
 * complete account experience") — Admin must be able to view AND change a
 * business's primary language, not just view it (previously admin had NO
 * visibility into a business's language at all — confirmed by investigation:
 * zero `locale` references anywhere in the Partners list/detail views).
 * Writes the same real `partners.locale` column (migration 160) the
 * business's own Settings page and the whole dashboard's own
 * BusinessLocalizationProvider read — one account-level value, not a
 * second admin-only copy.
 */
export async function updatePartnerLocale(id, locale, adminId) {
  if (locale !== 'nl' && locale !== 'en') {
    const err = new Error('locale must be one of: nl, en');
    err.code = 'invalid_locale';
    err.status = 400;
    throw err;
  }
  const { data: before } = await supabaseAdmin.from('partners').select('locale').eq('id', id).maybeSingle();

  const { data, error } = await supabaseAdmin
    .from('partners')
    .update({ locale })
    .eq('id', id)
    .select('id, locale')
    .maybeSingle();
  if (error) throw error;
  if (!data) {
    const err = new Error('Partner not found');
    err.code = 'partner_not_found';
    err.status = 404;
    throw err;
  }

  if (adminId && before && before.locale !== locale) {
    await logAuditEvent({
      partnerId: id,
      entityType: ENTITY_TYPE.PARTNER,
      entityId: id,
      action: AUDIT_ACTION.PARTNER_LOCALE_UPDATED,
      actorId: adminId,
      actorType: ACTOR_TYPE.ADMIN,
      metadata: { before: before.locale, after: locale },
    });
  }

  return data;
}

/**
 * Onboarding State Machine Rework (Tracks 03+04, TASK 1) — resolves this
 * partner's currently-open (`status='in_review'`) `partner_onboarding_reviews`
 * row to `newStatus`, stamping `resolved_by`/`resolved_at`/`note`. Shared by
 * approveOnboarding/requestOnboardingChanges/rejectOnboarding below — all
 * three transitions resolve exactly one open review row the same way, only
 * the target status/note differ.
 *
 * Returns null (not an error) if no open review row exists — a real,
 * possible case for any `partners` row that predates this task (every
 * pre-existing 'live' partner, and any 'in_review' row created before this
 * migration shipped) — these three functions' own `onboarding_status`
 * guards already run first, so reaching this with no row is a genuine gap
 * in history, not a bug to throw on.
 *
 * @returns {Promise<{ id: string, revision: number }|null>}
 */
async function resolveOpenReview(partnerId, { status, resolvedBy, note }) {
  let { data: targetReview, error: findErr } = await supabaseAdmin
    .from('partner_onboarding_reviews')
    .select('id, revision')
    .eq('partner_id', partnerId)
    .eq('status', 'in_review')
    .order('revision', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (findErr) throw findErr;

  if (!targetReview) {
    const { data: latestReview, error: latestErr } = await supabaseAdmin
      .from('partner_onboarding_reviews')
      .select('id, revision')
      .eq('partner_id', partnerId)
      .order('revision', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (latestErr) throw latestErr;
    targetReview = latestReview;
  }
  if (!targetReview) return null;

  const { error: updateErr } = await supabaseAdmin
    .from('partner_onboarding_reviews')
    .update({
      status,
      resolved_by: resolvedBy,
      resolved_at: new Date().toISOString(),
      note: note ?? null,
    })
    .eq('id', targetReview.id);
  if (updateErr) throw updateErr;

  return targetReview;
}

/**
 * POST .../approve — `in_review` → `approved_awaiting_payment`. Only valid
 * from `in_review`; server-side gated on phone_verified OR in_person_verified
 * already being true on the ROW (reads current DB state, does not trust a
 * request-body flag for this — an admin must have actually saved a
 * verification flag via updatePartnerVerification first, matching this
 * task's brief exactly).
 *
 * @param {string} id
 * @param {string} adminSub - req.admin.sub (JWT `sub` claim — same field
 *   admin.deletion-requests.controller.js's approve/reject already use for
 *   an actor id, confirmed by reading services/admin.service.js's own
 *   jwt.sign() call rather than guessing `.id`/`.adminId`).
 * @returns {Promise<{ error: string } | { data: object }>}
 */
export async function approveOnboarding(id, adminSub, { translationsConfirmed = false, offer: offerInput = null } = {}) {
  // Selected Partners (15 Dec 2026): the annual offer is chosen in this same review. Nothing chosen = Standard (never an
  // automatic discount). Validated before anything is written.
  const offerFreeMonths = offerInput?.freeMonths == null ? 0 : Number(offerInput.freeMonths);
  if (!OFFER_FREE_MONTHS.includes(offerFreeMonths)) return { error: 'invalid_offer' };
  const { data: partner, error: pErr } = await supabaseAdmin
    .from('partners')
    .select('onboarding_status, phone_verified, in_person_verified, onboarding_gift_id')
    .eq('id', id)
    .maybeSingle();
  if (pErr) throw pErr;
  if (!partner) return { error: 'not_found' };
  if (partner.onboarding_status !== 'in_review') return { error: 'invalid_status' };
  if (!partner.phone_verified && !partner.in_person_verified) return { error: 'not_verified' };
  // Simplified gift mapping: the first Gift is classified by Admin during the combined review - no approval without an active category.
  if (!(await assertGiftClassified(partner.onboarding_gift_id)).ok) return { error: 'gift_not_classified' };

  // Voucher 1.0: an Offer's t.w.v. is verified during this same review, the card colour depends on it.
  if (partner.onboarding_gift_id) {
    const { data: gift, error: giftErr } = await supabaseAdmin
      .from('gifts')
      .select('type, price_cents, reference_value_cents, reference_value_verified_at')
      .eq('id', partner.onboarding_gift_id)
      .maybeSingle();
    if (giftErr) throw giftErr;
    if (gift?.type === 'offer' && !isReferenceValueVerified(gift)) return { error: 'reference_value_unverified' };
  }
  // A5 (checked last): the first Gift's text complete in NL + EN and confirmed by Admin during this review.
  const tr = await confirmGiftTranslations(partner.onboarding_gift_id, { confirmed: translationsConfirmed, adminId: adminSub });
  if (!tr.ok) return { error: tr.error, missing: tr.missing ?? [] };

  // Real, direct user-found bug: `in_review` is reachable a SECOND time via
  // `requestOnboardingChanges` being called from `approved_awaiting_payment`
  // or `paid_awaiting_activation` (a real, deliberate feature — admin sends
  // a business that's already PAID back for a correction, e.g. bad
  // coordinates). Unconditionally resetting to `approved_awaiting_payment`
  // here is only correct for a genuine FIRST approval — for this
  // resubmission case it silently threw away a real, already-active
  // subscription: the business landed back at "choose a plan," the Plan
  // page correctly refused to charge them again (they already have an
  // active subscription), but `onboarding_status` never advanced past
  // `approved_awaiting_payment` either — a real, confirmed navigation dead
  // end (repro'd live: Plan page bounces back to the Activate screen,
  // which bounces back to "choose a plan," forever). If a real, active
  // subscription already exists for this partner, the correct next status
  // is `paid_awaiting_activation` — payment is genuinely already done.
  const { data: existingSubscription, error: subErr } = await supabaseAdmin
    .from('lg_subscriptions')
    .select('status')
    .eq('partner_id', id)
    .maybeSingle();
  if (subErr) throw subErr;
  const alreadyPaid = existingSubscription?.status === LG_SUBSCRIPTION_STATUS.ACTIVE;
  const nextStatus = alreadyPaid ? 'paid_awaiting_activation' : 'approved_awaiting_payment';

  // The offer is saved before the approval itself: if saving fails, the business does not advance. Once a business has
  // paid, its locked fee is never changed through the review (a re-review after payment keeps the paid offer).
  let assignedOffer = null;
  let previousOffer = null;
  if (!alreadyPaid) {
    const settled = await settleOpenAttempts(id);
    if (settled.error) return { error: settled.error };
    previousOffer = await getCurrentOffer(id);
    assignedOffer = await createOfferVersion(id, { freeMonths: offerFreeMonths, adminId: adminSub, reason: offerInput?.reason });
  }

  const { data, error } = await supabaseAdmin
    .from('partners')
    .update({
      onboarding_status: nextStatus,
      reviewed_by: adminSub,
      reviewed_at: new Date().toISOString(),
      changes_requested_note: null, // nothing pending to show the business anymore
    })
    .eq('id', id)
    .eq('onboarding_status', 'in_review')
    .select('onboarding_status, reviewed_by, reviewed_at')
    .maybeSingle();
  if (error || !data) {
    await discardOfferVersion(assignedOffer, previousOffer);
    if (error) throw error;
    return { error: 'invalid_status' };
  }

  const review = await resolveOpenReview(id, { status: 'approved', resolvedBy: adminSub });
  await logAuditEvent({
    partnerId: id,
    entityType: ENTITY_TYPE.ONBOARDING,
    entityId: review?.id ?? id,
    action: AUDIT_ACTION.ONBOARDING_APPROVED,
    actorId: adminSub,
    actorType: ACTOR_TYPE.ADMIN,
    metadata: { previousStatus: 'in_review', newStatus: nextStatus, offer_free_months: assignedOffer?.free_months ?? null },
  });
  if (assignedOffer) await logOfferAssigned(id, assignedOffer, { adminId: adminSub, previousOffer });
  // A Selected Partner gets the personal offer email (queued only now, after the approval committed); everyone else keeps
  // the existing approval notification.
  if (assignedOffer && isSelectedOffer(assignedOffer)) await queueOfferEmail(assignedOffer, 'approval');
  else await notifyOnboardingEvent(id, 'approved', { revision: review?.revision });

  return { data: { ...data, offer: presentOffer(assignedOffer) } };
}

/**
 * POST .../offer/reissue — a deliberate correction of an approved, still unpaid offer. Open payment attempts for the old
 * price are cancelled at Mollie first (a payment Mollie is still processing blocks the reissue), the old version is
 * superseded, and a Selected Partner receives the corrected confirmation once the new snapshot is saved.
 */
export async function reissuePartnerOffer(id, adminSub, { freeMonths, reason } = {}) {
  const months = Number(freeMonths);
  if (!OFFER_FREE_MONTHS.includes(months)) return { error: 'invalid_offer' };
  const { data: partner, error: pErr } = await supabaseAdmin.from('partners').select('onboarding_status').eq('id', id).maybeSingle();
  if (pErr) throw pErr;
  if (!partner) return { error: 'not_found' };
  // Client decision (17 Dec 2026): a business rejoining after its subscription lapsed pays the Standard rate by default, but
  // Admin may assign it a new offer. So an offer can be (re)assigned while approved and unpaid, or while live without access.
  if (!['approved_awaiting_payment', 'live'].includes(partner.onboarding_status)) return { error: 'invalid_status' };
  const { data: sub } = await supabaseAdmin.from('lg_subscriptions').select('status, current_period_end').eq('partner_id', id).maybeSingle();
  if (sub && computeAccessActive(sub)) return { error: partner.onboarding_status === 'live' ? 'subscription_active' : 'already_paid' };
  if (partner.onboarding_status === 'live' && !sub) return { error: 'invalid_status' };

  const settled = await settleOpenAttempts(id);
  if (settled.error) return { error: settled.error };
  const previousOffer = await getCurrentOffer(id);
  const offer = await createOfferVersion(id, { freeMonths: months, adminId: adminSub, reason });
  await logOfferAssigned(id, offer, { adminId: adminSub, reissue: true, previousOffer });
  // The offer email links to the onboarding payment step; a rejoining (live) business pays on its plan page instead, so
  // LocalGifts tells it personally.
  if (isSelectedOffer(offer) && partner.onboarding_status === 'approved_awaiting_payment') await queueOfferEmail(offer, 'approval');
  return { data: presentOffer(offer) };
}

/**
 * POST .../request-changes — `in_review` → `changes_required`. Note is
 * required (the business's only signal for what to fix) — validated by the
 * controller before this is called, checked again here defensively.
 *
 * @param {string} id
 * @param {string} adminSub
 * @param {string} note
 * @returns {Promise<{ error: string } | { data: object }>}
 */
export async function requestOnboardingChanges(id, adminSub, note) {
  if (!note || !note.trim()) return { error: 'note_required' };

  const { data: partner, error: pErr } = await supabaseAdmin
    .from('partners')
    .select('onboarding_status')
    .eq('id', id)
    .maybeSingle();
  if (pErr) throw pErr;
  if (!partner) return { error: 'not_found' };
  const ALLOWED_STATUSES = ['in_review', 'approved_awaiting_payment', 'paid_awaiting_activation'];
  if (!ALLOWED_STATUSES.includes(partner.onboarding_status)) return { error: 'invalid_status' };

  const previousStatus = partner.onboarding_status;

  const { data, error } = await supabaseAdmin
    .from('partners')
    .update({
      onboarding_status: 'changes_required',
      changes_requested_note: note.trim(),
      reviewed_by: adminSub,
      reviewed_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('onboarding_status, changes_requested_note')
    .single();
  if (error) throw error;

  const review = await resolveOpenReview(id, { status: 'changes_required', resolvedBy: adminSub, note: note.trim() });
  await logAuditEvent({
    partnerId: id,
    entityType: ENTITY_TYPE.ONBOARDING,
    entityId: review?.id ?? id,
    action: AUDIT_ACTION.ONBOARDING_CHANGES_REQUESTED,
    actorId: adminSub,
    actorType: ACTOR_TYPE.ADMIN,
    reason: note.trim(),
    metadata: { previousStatus, newStatus: 'changes_required' },
  });
  await notifyOnboardingEvent(id, 'changes_required', { revision: review?.revision, note: note.trim() });

  return { data };
}

/**
 * POST .../reject — `in_review` → `rejected` (terminal). Design decision,
 * per this task's own brief: the schema has no field named specifically for
 * a rejection reason — `changes_requested_note` (customer-facing, cleared
 * on resubmit) is the one field OnboardingBanner.jsx/OnboardingStatusScreen.
 * jsx could plausibly read for either state, and is semantically identical
 * ("why was this decision made, shown to the business") — reused rather
 * than adding a new column for the same concept. `submitForReview` already
 * only accepts `draft`/`changes_required` as a starting status (confirmed
 * by reading it directly, not assumed) — a `rejected` business genuinely
 * cannot resubmit through the existing endpoint; nothing here adds a resubmit
 * path for it, matching the state diagram's own lack of an edge for one.
 *
 * Pre-launch 50-point check #5 fix — a reason is now REQUIRED here, same
 * bar `requestOnboardingChanges` already enforced. This was a real,
 * confirmed asymmetry: the checklist explicitly asks for a reason on BOTH
 * Changes Required and Reject, but this used to accept an empty/missing
 * note silently (the admin UI's own dialog even labelled it "optional").
 * A rejection is TERMINAL — the business gets no other explanation for why
 * their application was refused, making a reason more important here than
 * for Changes Required, not less.
 *
 * @param {string} id
 * @param {string} adminSub
 * @param {string} note - required
 * @returns {Promise<{ error: string } | { data: object }>}
 */
export async function rejectOnboarding(id, adminSub, note) {
  if (!note || !note.trim()) return { error: 'note_required' };

  const { data: partner, error: pErr } = await supabaseAdmin
    .from('partners')
    .select('onboarding_status')
    .eq('id', id)
    .maybeSingle();
  if (pErr) throw pErr;
  if (!partner) return { error: 'not_found' };
  if (partner.onboarding_status !== 'in_review') return { error: 'invalid_status' };

  const { data, error } = await supabaseAdmin
    .from('partners')
    .update({
      onboarding_status: 'rejected',
      changes_requested_note: note.trim(),
      reviewed_by: adminSub,
      reviewed_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('onboarding_status, changes_requested_note')
    .single();
  if (error) throw error;

  const review = await resolveOpenReview(id, { status: 'rejected', resolvedBy: adminSub, note: note.trim() });
  await logAuditEvent({
    partnerId: id,
    entityType: ENTITY_TYPE.ONBOARDING,
    entityId: review?.id ?? id,
    action: AUDIT_ACTION.ONBOARDING_REJECTED,
    actorId: adminSub,
    actorType: ACTOR_TYPE.ADMIN,
    reason: note.trim(),
    metadata: { previousStatus: 'in_review', newStatus: 'rejected' },
  });
  await notifyOnboardingEvent(id, 'rejected', { revision: review?.revision, note: note.trim() });

  return { data };
}

/**
 * POST .../reopen — `rejected` → `in_review`, admin-only. Direct
 * project-owner request: `rejected` was genuinely terminal (confirmed —
 * `submitForReview` only ever accepts `draft`/`changes_required` as a
 * starting status, and the admin UI's own copy says so outright), but a
 * real business can still convince an admin to reconsider off-platform (a
 * phone call, an email) after the fact — there was no way back in once
 * rejected. This is the one new edge that adds.
 *
 * Reopens the SAME review row (not a new revision — the business hasn't
 * resubmitted anything; this is the admin reconsidering the identical
 * submission) so `resolveOpenReview`'s own "find the one open review"
 * lookup (used by approve/request-changes/reject) finds a real row again
 * on the next decision, instead of the "no open review" gap those three
 * functions already tolerate for other, genuinely historical cases.
 *
 * @param {string} id
 * @param {string} adminSub
 * @returns {Promise<{ error: string } | { data: object }>}
 */
export async function reopenOnboarding(id, adminSub) {
  const { data: partner, error: pErr } = await supabaseAdmin
    .from('partners')
    .select('onboarding_status')
    .eq('id', id)
    .maybeSingle();
  if (pErr) throw pErr;
  if (!partner) return { error: 'not_found' };
  if (partner.onboarding_status !== 'rejected') return { error: 'invalid_status' };

  const { data, error } = await supabaseAdmin
    .from('partners')
    .update({
      onboarding_status: 'in_review',
      reviewed_by: adminSub,
      reviewed_at: new Date().toISOString(),
      changes_requested_note: null, // was the rejection reason — no longer the current decision
    })
    .eq('id', id)
    .select('onboarding_status')
    .single();
  if (error) throw error;

  const { data: latestReview, error: reviewErr } = await supabaseAdmin
    .from('partner_onboarding_reviews')
    .select('id, revision')
    .eq('partner_id', id)
    .order('revision', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (reviewErr) throw reviewErr;

  if (latestReview) {
    const { error: updateReviewErr } = await supabaseAdmin
      .from('partner_onboarding_reviews')
      .update({ status: 'in_review', resolved_by: null, resolved_at: null })
      .eq('id', latestReview.id);
    if (updateReviewErr) throw updateReviewErr;
  }

  await logAuditEvent({
    partnerId: id,
    entityType: ENTITY_TYPE.ONBOARDING,
    entityId: latestReview?.id ?? id,
    action: AUDIT_ACTION.ONBOARDING_REOPENED,
    actorId: adminSub,
    actorType: ACTOR_TYPE.ADMIN,
    metadata: { previousStatus: 'rejected', newStatus: 'in_review' },
  });

  // Deliberately no notifyOnboardingEvent() call here — that service's
  // event set (EVENT_TO_ACTIVITY_TYPE/EVENT_TITLES/EVENT_TO_CTA) is a
  // fixed, known list with no 'reopened' case, and the real scenario this
  // was built for (the business already convinced an admin off-platform)
  // means they already know their application is being reconsidered. A
  // real, disclosed scope decision, not an oversight — extending that
  // notification system for one admin-only edge case wasn't judged worth
  // it in this pass.

  return { data };
}

// ─── TASK 1 (Tracks 03+04, Onboarding State Machine Rework) — Confirm Go Live ─
// The new manual admin gate between payment (`paid_awaiting_activation`,
// set by services/lg.subscription.webhook.service.js:activateSubscription)
// and `live`. Replaces the pre-rework activateSubscription's own inline
// auto-activation block — see that file's own doc comments for exactly what
// moved here and why (never duplicated in both places).

function guardError(code, message) {
  const err = new Error(message);
  err.code = code;
  err.status = 400;
  return err;
}

/**
 * Deep-ish equality for the narrow snapshot shape buildOnboardingSnapshot()
 * produces (services/business.onboarding.service.js) — every value is a
 * primitive, a plain {lat,lng} object, or null, never an array/nested
 * collection, so JSON.stringify is a safe, simple comparison here (this is
 * NOT a general-purpose deep-equal — don't reuse it for shapes with
 * non-deterministic key ordering from a real object, e.g. anything read
 * back from Postgres jsonb with more keys than were written).
 */
export function snapshotFieldsMatch(snapshotEntity, currentEntity, fields) {
  const mismatches = [];
  for (const key of fields) {
    const before = snapshotEntity?.[key] ?? null;
    const after = currentEntity?.[key] ?? null;
    if (JSON.stringify(before) !== JSON.stringify(after)) mismatches.push(key);
  }
  return mismatches;
}

/**
 * Same comparison as snapshotFieldsMatch, but returns the before/after values
 * too, so the admin UI can say "end_date: none → 11 Nov 2026" instead of only
 * naming the field.
 */
export function snapshotFieldDiffs(snapshotEntity, currentEntity, fields) {
  return snapshotFieldsMatch(snapshotEntity, currentEntity, fields).map((field) => ({
    field,
    before: snapshotEntity?.[field] ?? null,
    after: currentEntity?.[field] ?? null,
  }));
}

/**
 * POST /api/admin/partners/:id/accept-current-data — the admin-side way past
 * Confirm Go Live's revision_mismatch guard when the change was made on
 * purpose by an admin (client report 2026-11-02: an admin edited the approved
 * Gift's end date in Give Admin after approval, and the business could then
 * only go live by being sent back to a full review).
 *
 * Never mutates the approved snapshot (it stays the immutable record of what
 * was reviewed). Instead it writes a NEW approved revision whose snapshot is
 * the current data, resolved by this admin, with the accepted diffs in the
 * audit trail. confirmGoLive already reads the latest approved revision, so
 * no guard is loosened. Only allowed in the material-field-locked statuses —
 * before approval the normal review flow already covers changes.
 */
export async function acceptCurrentOnboardingData(partnerId, adminSub) {
  const { data: partner, error: pErr } = await supabaseAdmin
    .from('partners')
    .select('onboarding_status, onboarding_gift_id')
    .eq('id', partnerId)
    .maybeSingle();
  if (pErr) throw pErr;
  if (!partner) return { error: 'not_found' };
  if (!LOCKED_ONBOARDING_STATUSES.includes(partner.onboarding_status)) return { error: 'invalid_status' };

  const { data: approvedReview, error: rErr } = await supabaseAdmin
    .from('partner_onboarding_reviews')
    .select('*')
    .eq('partner_id', partnerId)
    .eq('status', 'approved')
    .order('revision', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (rErr) throw rErr;
  if (!approvedReview) return { error: 'no_approved_review' };

  const [{ data: location, error: locErr }, { data: gift, error: giftErr }] = await Promise.all([
    supabaseAdmin.from('locations').select('*').eq('partner_id', partnerId).maybeSingle(),
    supabaseAdmin.from('gifts').select('*').eq('id', partner.onboarding_gift_id).maybeSingle(),
  ]);
  if (locErr) throw locErr;
  if (giftErr) throw giftErr;
  if (!location || !gift) return { error: 'not_found' };

  const diffs = {
    location: snapshotFieldDiffs(approvedReview.snapshot?.location, location, REVIEW_LOCATION_FIELDS),
    gift: snapshotFieldDiffs(approvedReview.snapshot?.gift, gift, REVIEW_GIFT_FIELDS),
  };
  if (diffs.location.length === 0 && diffs.gift.length === 0) return { error: 'no_changes' };

  const { data: latest, error: latestErr } = await supabaseAdmin
    .from('partner_onboarding_reviews')
    .select('revision')
    .eq('partner_id', partnerId)
    .order('revision', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (latestErr) throw latestErr;
  const revision = (latest?.revision ?? 0) + 1;
  const now = new Date().toISOString();

  const { data: review, error: insErr } = await supabaseAdmin
    .from('partner_onboarding_reviews')
    .insert({
      partner_id: partnerId,
      revision,
      review_target: approvedReview.review_target,
      snapshot: await buildOnboardingSnapshot(partnerId, location, gift),
      status: 'approved',
      submitted_at: now,
      resolved_by: adminSub,
      resolved_at: now,
      note: `Admin accepted changes made after approval of revision ${approvedReview.revision}.`,
    })
    .select('id, revision')
    .single();
  if (insErr) throw insErr;

  await logAuditEvent({
    partnerId,
    entityType: ENTITY_TYPE.ONBOARDING,
    entityId: review.id,
    action: AUDIT_ACTION.ONBOARDING_CHANGES_ACCEPTED,
    actorId: adminSub,
    actorType: ACTOR_TYPE.ADMIN,
    metadata: { fromRevision: approvedReview.revision, reviewRevision: revision, diffs },
  });

  return { data: { revision, diffs } };
}

/**
 * POST /api/admin/partners/:id/confirm-go-live — the ONLY path from
 * `paid_awaiting_activation` to `live`. Implements all 9 `activationGuards`
 * from the track 03/04 contract JSON literally (see CURRENT_TASK_PROMPT.md
 * §2b for the numbered list this function's own comments below cite).
 *
 * Pre-launch QA fix (point 11, "Confirm Go Live safeguards") — guards 7
 * (payout half) and 8 used to be disclosed no-ops (see git history for the
 * original reasoning). Re-investigated and wired to REAL, already-existing
 * mechanisms rather than invented ones:
 *   - Guard 7 (payout half): `partner_payout_details` (migration 107) is
 *     genuinely partner-scoped, not LC-specific despite its original
 *     "vendor manual payout" framing — one row per `partners.id`, the same
 *     `partners` row LG businesses use. The business already has a real
 *     submission UI (`/business/more/payouts`) and admin already has a
 *     real verify UI (`/admin/payouts`, `PayoutDetailDialog.jsx`,
 *     `verification_status: 'pending_review' -> 'verified'`) — this guard
 *     was the only thing not actually reading that data. Requires a row to
 *     exist AND be admin-`verified` (submitted-but-unverified is not
 *     enough — same rigor as guard 4's phone/in-person verification).
 *   - Guard 8 (businessAndGiftNotBlocked): no gift-specific block flag
 *     exists, and none is invented here — but `partners.active` (migration
 *     008) IS a real, already-wired admin on/off switch (`PATCH /api/admin/
 *     partners/:id/toggle`, `togglePartnerActive()` above), just never
 *     previously connected to this guard. Blocking the business blocks
 *     everything it does, including this Gift, so no separate per-Gift
 *     flag is needed for this guard's own stated scope.
 *
 * @param {string} partnerId
 * @param {string} adminId - req.admin.sub
 * @param {string} [correlationId] - caller-supplied id, threaded into the
 *   audit metadata only (no retry/idempotency-key mechanism reads it back
 *   yet — this endpoint is not wrapped in requireIdempotencyKey; a double
 *   double-click just hits guard 9 (`already_live`) harmlessly the second
 *   time).
 * @returns {Promise<object>} the now-live partner's onboarding fields
 * @throws {Error} `.code` one of: not_paid_awaiting_activation, already_live,
 *   no_approved_review, gift_not_approved, revision_mismatch, not_verified,
 *   subscription_not_active, location_invalid, payout_not_verified,
 *   business_blocked, gift_invalid, not_found
 */
export async function confirmGoLive(partnerId, adminId, correlationId) {
  const { data: partner, error: partnerErr } = await supabaseAdmin
    .from('partners')
    .select('onboarding_status, onboarding_gift_id, phone_verified, in_person_verified, active')
    .eq('id', partnerId)
    .maybeSingle();
  if (partnerErr) throw partnerErr;
  if (!partner) throw guardError('not_found', 'Partner not found');

  // Guard 9 — notAlreadyActivated. Checked early (cheap, and distinguishes
  // "already live" from "never got as far as approved_awaiting_payment" —
  // guard 1 below would otherwise report both as the same generic mismatch).
  if (partner.onboarding_status === 'live') {
    throw guardError('already_live', 'This business is already live.');
  }

  // Guard 1 — stateIsPaidAwaitingActivation.
  if (partner.onboarding_status !== 'paid_awaiting_activation') {
    throw guardError('not_paid_awaiting_activation', `Cannot confirm go-live from status "${partner.onboarding_status}" — payment has not been confirmed yet.`);
  }

  // Guard 3 — businessApproved, and Guard 5 — firstGiftApproved (same row:
  // review_target='business_and_first_gift' means an approved review
  // resolves both at once — see migration 142's own header comment).
  const { data: approvedReview, error: reviewErr } = await supabaseAdmin
    .from('partner_onboarding_reviews')
    .select('*')
    .eq('partner_id', partnerId)
    .eq('status', 'approved')
    .order('revision', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (reviewErr) throw reviewErr;
  if (!approvedReview) {
    throw guardError('no_approved_review', 'No approved review found for this business.');
  }
  if (approvedReview.review_target !== 'business_and_first_gift') {
    throw guardError('gift_not_approved', 'The onboarding Gift has not been approved as part of this review.');
  }

  if (!partner.onboarding_gift_id) {
    throw guardError('gift_not_approved', 'This business has no onboarding Gift on record.');
  }

  const [{ data: location, error: locErr }, { data: gift, error: giftErr }] = await Promise.all([
    supabaseAdmin.from('locations').select('*').eq('partner_id', partnerId).maybeSingle(),
    supabaseAdmin.from('gifts').select('*').eq('id', partner.onboarding_gift_id).maybeSingle(),
  ]);
  if (locErr) throw locErr;
  if (giftErr) throw giftErr;
  if (!location) throw guardError('location_invalid', 'No location found for this business.');
  if (!gift) throw guardError('gift_not_approved', 'The approved onboarding Gift could not be found.');

  // Guard 2 — approvedRevisionMatchesCurrentData. The real backstop the
  // material-field lock (services/business.onboarding.service.js:
  // assertFieldsNotLocked) is supposed to make structurally unreachable in
  // the normal flow — checked for real anyway, per the brief's own
  // instruction, rather than trusted blindly.
  const locationMismatches = snapshotFieldsMatch(approvedReview.snapshot?.location, location, REVIEW_LOCATION_FIELDS);
  const giftMismatches = snapshotFieldsMatch(approvedReview.snapshot?.gift, gift, REVIEW_GIFT_FIELDS);
  if (locationMismatches.length > 0 || giftMismatches.length > 0) {
    const err = guardError('revision_mismatch', 'The approved business/Gift data no longer matches what was approved — request a fresh review before going live.');
    err.fields = { location: locationMismatches, gift: giftMismatches };
    throw err;
  }

  // Guard 4 — businessVerified.
  if (!partner.phone_verified && !partner.in_person_verified) {
    throw guardError('not_verified', 'This business has not been phone- or in-person-verified.');
  }

  // Guard 6 — paymentServerVerifiedAndReconciled.
  const { data: subscription, error: subErr } = await supabaseAdmin
    .from('lg_subscriptions')
    .select('status')
    .eq('partner_id', partnerId)
    .maybeSingle();
  if (subErr) throw subErr;
  if (subscription?.status !== LG_SUBSCRIPTION_STATUS.ACTIVE) {
    throw guardError('subscription_not_active', `The bound subscription is not active (status: ${subscription?.status ?? 'none'}).`);
  }

  // Guard 7 — payoutAndLocationValid (location half).
  if (!hasFiniteCoordinates(location.coordinates)) {
    throw guardError('location_invalid', 'This location does not have valid, geocoded coordinates.');
  }

  // Guard 7 — payoutAndLocationValid (payout half; see this function's own
  // doc comment above — real `partner_payout_details` data, not invented).
  // Mollie Connect (8 Dec 2026): after the switch-over the business is paid by Mollie on its own account, so a ready Mollie connection
  // replaces the verified bank details LocalGifts needed for its own payouts.
  if (connectSwitchActive()) {
    const mollie = await getMollieStatus(partnerId);
    if (!mollie.ready) throw guardError('mollie_not_ready', 'This business has not connected a Mollie account that can receive payments yet.');
  } else {
    const payoutDetails = await getPayoutDetails(partnerId);
    if (!payoutDetails || payoutDetails.verification_status !== 'verified') {
      throw guardError('payout_not_verified', 'This business has not submitted admin-verified payout details yet.');
    }
  }

  // Guard 8 — businessAndGiftNotBlocked (see this function's own doc
  // comment above — reuses the real, already-wired `partners.active` toggle).
  if (partner.active === false) {
    throw guardError('business_blocked', 'This business has been deactivated by an admin.');
  }

  // Same real safety check activateSubscription used to run inline before
  // this rework — reused, not reinvented, per the brief's own instruction.
  const giftIssue = validateGiftForPublish(gift);
  if (giftIssue) {
    throw guardError('gift_invalid', giftIssue);
  }

  // Voucher 1.0: covers a business that was approved before this rule existed. This step publishes the Gift.
  if (gift.type === 'offer' && !isReferenceValueVerified(gift)) {
    throw guardError('reference_value_unverified', 'Verify the t.w.v. of this Offer first.');
  }

  // ─── All 9 guards passed — atomic activation ───────────────────────────
  const { error: rpcErr } = await supabaseAdmin.rpc('confirm_partner_go_live', {
    p_partner_id: partnerId,
    p_gift_id: gift.id,
  });
  if (rpcErr) throw rpcErr;

  // Client decision (17 Dec 2026): the 12 months run from the Go Live date, not from the payment date. The subscription's
  // period restarts now and its yearly Mollie renewal is scheduled for one year from today. Never blocks the Go Live itself.
  const term = await startTermAtGoLive(partnerId, new Date());

  await logAuditEvent({
    partnerId,
    entityType: ENTITY_TYPE.ONBOARDING,
    entityId: approvedReview.id,
    action: AUDIT_ACTION.ONBOARDING_ACTIVATED,
    actorId: adminId,
    actorType: ACTOR_TYPE.ADMIN,
    metadata: { previousStatus: 'paid_awaiting_activation', newStatus: 'live', reviewRevision: approvedReview.revision, correlationId: correlationId ?? null, period_end: term.current_period_end ?? null, renewal_error: term.error ?? null },
  });
  // Closes docs/KNOWN_ISSUES.md #23 for real this time — the grant now lives
  // in exactly one place (the RPC above), never duplicated in
  // activateSubscription (see that file's own updated doc comment). Logged
  // separately here rather than via setPartnerCapability() itself, since
  // that function's own upsert would be a second, redundant write against
  // the same row the RPC just wrote atomically — this call only records the
  // audit trail entry, matching every other CAPABILITY_CHANGED call site's
  // shape.
  await logAuditEvent({
    partnerId,
    entityType: ENTITY_TYPE.CAPABILITY,
    entityId: partnerId,
    action: AUDIT_ACTION.CAPABILITY_CHANGED,
    actorId: adminId,
    actorType: ACTOR_TYPE.ADMIN,
    metadata: { capability: 'gifts', before: false, after: true, viaConfirmGoLive: true },
  });
  await notifyOnboardingEvent(partnerId, 'live', { revision: approvedReview.revision });

  const { data: updatedPartner, error: finalReadErr } = await supabaseAdmin
    .from('partners')
    .select('onboarding_status, reviewed_by, reviewed_at')
    .eq('id', partnerId)
    .single();
  if (finalReadErr) throw finalReadErr;
  return updatedPartner;
}
