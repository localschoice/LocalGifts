/**
 * services/admin.dashboard.service.js
 *
 * Aggregated operational counts for the admin dashboard.
 * One round-trip per metric (mostly head:true count queries), run in parallel.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { getLgLocationIds } from './adminGive.business.service.js';

const round2 = (n) => Math.round(n * 100) / 100;

/** Count rows in `table`, optionally narrowed by `build(query)`. */
async function countOf(table, build = (q) => q) {
  const { count, error } = await build(
    supabaseAdmin.from(table).select('id', { count: 'exact', head: true })
  );
  if (error) throw error;
  return count ?? 0;
}

// Direct user report (2026-10-05) — `partners`/`locations` are the same
// shared tables an LG self-registered business also lives in
// (`partners.submitted_at` is only ever set by LG's own onboarding
// `submitForReview`, never by LC's `createPartner` — the same real signal
// `admin/partners/page.jsx`'s own product filter already uses). The
// classic dashboard's Partners/Catalog counts were plain `countOf()` over
// the whole table, so an LG business inflated "Active Partners"/"Active
// Locations" even though this dashboard is LC-only now that LG has its
// own portal/dashboard. Fetches the real LC subset directly instead of a
// second blanket count.
async function getLcPartnerAndLocationCounts() {
  const { data: partners, error: partnersErr } = await supabaseAdmin
    .from('partners')
    .select('id, active, submitted_at');
  if (partnersErr) throw partnersErr;

  const lcPartners = (partners ?? []).filter((p) => !p.submitted_at);
  const lcPartnerIds = new Set(lcPartners.map((p) => p.id));

  const { data: locations, error: locationsErr } = await supabaseAdmin
    .from('locations')
    .select('id, active, partner_id');
  if (locationsErr) throw locationsErr;

  const lcLocations = (locations ?? []).filter((l) => !l.partner_id || lcPartnerIds.has(l.partner_id));

  return {
    partnersTotal: lcPartners.length,
    partnersActive: lcPartners.filter((p) => p.active).length,
    locationsTotal: lcLocations.length,
    locationsActive: lcLocations.filter((l) => l.active).length,
  };
}

export async function getDashboardStats() {
  const nowIso = new Date().toISOString();

  const [
    customers,
    passesTotal,
    passesActive,
    passesExpired,
    { locationsTotal, locationsActive, partnersTotal, partnersActive },
    dealsTotal,
    dealsActive,
    paidPayments,
    rewardRows,
    // Direct user request ("rethink the dashboard so admin never misses
    // important things") — LocalGifts had ZERO presence on this dashboard
    // before this. Real counts, same table/column this codebase's own
    // admin pages already treat as authoritative (see getNeedsAttention()
    // below for the equivalent per-field sourcing notes). Now only read by
    // the /lg-admin dashboard (its own filtered copy of this response) —
    // the classic /admin dashboard stopped displaying these 2026-10-05.
    lgBusinessesLive,
    giftsPublished,
    giftsTotal,
    lgPaidPayments,
  ] = await Promise.all([
    // Same LC-participation signal as admin.customers.service.js's own
    // list query (`passes!inner`) — a plain `countOf('profiles')` counted
    // every LocalGifts-only account too.
    supabaseAdmin.from('profiles').select('id, passes!inner(id)', { count: 'exact', head: true }).then(({ count, error }) => {
      if (error) throw error;
      return count ?? 0;
    }),
    countOf('passes'),
    countOf('passes', (q) => q.eq('status', 'active').gt('expiration_date', nowIso)),
    countOf('passes', (q) => q.eq('status', 'active').lte('expiration_date', nowIso)),
    getLcPartnerAndLocationCounts(),
    countOf('deals'),
    countOf('deals', (q) => q.eq('active', true)),
    supabaseAdmin.from('payments').select('amount_cents').eq('status', 'paid'),
    supabaseAdmin.from('rewards').select('reward_amount, status'),
    countLiveLgBusinesses(),
    countOf('gifts', (q) => q.eq('status', 'published')),
    countOf('gifts'),
    supabaseAdmin.from('payments').select('amount_cents').eq('product', 'lg_gift').eq('status', 'paid'),
  ]);

  if (paidPayments.error) throw paidPayments.error;
  if (rewardRows.error) throw rewardRows.error;
  if (lgPaidPayments.error) throw lgPaidPayments.error;

  const payRows = paidPayments.data ?? [];
  const revenue_cents = payRows.reduce((s, p) => s + (p.amount_cents ?? 0), 0);

  const lgPayRows = lgPaidPayments.data ?? [];
  const lg_revenue_cents = lgPayRows.reduce((s, p) => s + (p.amount_cents ?? 0), 0);

  const rwRows = rewardRows.data ?? [];
  let rewardsTotal = 0, pending = 0, approved = 0, paid = 0, referrals = 0;
  for (const r of rwRows) {
    const amt = Number(r.reward_amount) || 0;
    if (r.status !== 'Invalid') {
      rewardsTotal += amt;
      referrals += 1;
    }
    if (r.status === 'Pending') pending += amt;
    else if (r.status === 'Approved') approved += amt;
    else if (r.status === 'Paid') paid += amt;
  }

  return {
    customers,
    passes:    { total: passesTotal, active: passesActive, expired: passesExpired },
    locations: { total: locationsTotal, active: locationsActive },
    deals:     { total: dealsTotal, active: dealsActive },
    partners:  { total: partnersTotal, active: partnersActive },
    purchases: { count: payRows.length, revenue_cents },
    referrals: { total: referrals },
    rewards:   { total: round2(rewardsTotal), pending: round2(pending), approved: round2(approved), paid: round2(paid) },
    lg: {
      businesses_live: lgBusinessesLive,
      gifts_published: giftsPublished,
      gifts_total: giftsTotal,
      purchases: lgPayRows.length,
      revenue_cents: lg_revenue_cents,
    },
  };
}

// "Businesses LIVE" used to count every partner with onboarding_status 'live' -
// but that is the column default for admin-created LocalsChoice partners too, so
// LC-only venues inflated the LocalGifts number (99 vs 30 real LG businesses).
// Count the same rows the LocalGifts Businesses list shows: LG locations whose
// partner is live.
async function countLiveLgBusinesses() {
  const lgLocationIds = await getLgLocationIds();
  if (lgLocationIds.size === 0) return 0;
  const { data: livePartners, error: pErr } = await supabaseAdmin.from('partners').select('id').eq('onboarding_status', 'live');
  if (pErr) throw pErr;
  if (!livePartners?.length) return 0;
  const { data: locs, error: lErr } = await supabaseAdmin.from('locations').select('id').in('partner_id', livePartners.map((p) => p.id)).in('id', [...lgLocationIds]);
  if (lErr) throw lErr;
  return (locs ?? []).length;
}

// Admin cleanup (client review 2023-10-26): a dashboard card must count exactly
// what its list shows. The Business reviews queue only contains partners that
// actually submitted (they have a partner_onboarding_reviews row), so count the
// same set - a partner flipped to in_review without ever submitting is not
// actionable from that queue and used to inflate this number.
async function countOnboardingQueue(statuses) {
  const [{ data: reviewRows, error: rErr }, { data: partnerRows, error: pErr }] = await Promise.all([
    supabaseAdmin.from('partner_onboarding_reviews').select('partner_id').eq('review_target', 'business_and_first_gift'),
    supabaseAdmin.from('partners').select('id').in('onboarding_status', statuses),
  ]);
  if (rErr) throw rErr;
  if (pErr) throw pErr;
  const submitted = new Set((reviewRows ?? []).map((r) => r.partner_id));
  return (partnerRows ?? []).filter((p) => submitted.has(p.id)).length;
}

/**
 * Direct user request — a real "Needs Attention" panel aggregating every
 * pending/actionable admin queue across BOTH products, so nothing important
 * gets missed by only ever showing up on its own page. Every count below is
 * a real existing status/column this codebase's own admin pages already
 * treat as "needs an admin decision" — nothing fabricated:
 *   - onboarding_reviews: partners.onboarding_status IN ('in_review',
 *     'paid_awaiting_activation') — the exact same "actionable" definition
 *     `admin.onboardingReviews.service.js:listOnboardingReviewQueue` uses to
 *     sort its own queue (in_review = awaiting a decision, paid_awaiting_
 *     activation = awaiting Confirm Go Live).
 *   - gift_reviews: gift_review_requests.status = 'pending' (admin.lg.
 *     service.js's own approve/reject guard: "reviewRow.status !== 'pending'").
 *   - profile_changes / gift_changes: their own *_change_requests.status =
 *     'pending' (migrations 146/147 — 'changes_requested' deliberately
 *     excluded, same reasoning as onboarding's changes_required: that state
 *     waits on the BUSINESS, not the admin).
 *   - deletion_requests: account_deletion_requests + location_deletion_
 *     requests, both status = 'pending' (constants/accountDeletion.js,
 *     constants/locationDeletion.js).
 *   - payout_details_pending_review: partner_payout_details.
 *     verification_status = 'pending_review' — admin.payouts.service.js's
 *     own comment calls this "the most important action" since it blocks
 *     BOTH products' payouts for that partner.
 *   - lc_payouts_pending / lg_payouts_pending: payout_batches /
 *     lg_payout_batches, status = 'pending' (batch created, awaiting the
 *     manual bank transfer + mark-paid step).
 *   - lg_delivery_failed / lg_payment_issues / lg_stuck_payments: the exact
 *     same three queries `admin.lg.service.js:getAttentionFeed()` already
 *     runs for the /admin/lg page's own Attention tab — reused here as
 *     cheap head:true counts instead of a second, differently-scoped
 *     implementation.
 *   - unread_inquiries / unread_contact: inquiry_submissions /
 *     contact_submissions, read = false.
 */
export async function getNeedsAttention() {
  const [
    onboardingReviews,
    onboardingInReview,
    onboardingAwaitingActivation,
    giftReviews,
    profileChanges,
    giftChanges,
    accountDeletions,
    locationDeletions,
    payoutDetailsPending,
    lcPayoutsPending,
    lgPayoutsPending,
    lgDeliveryFailed,
    lgPaymentIssues,
    lgStuckPayments,
    unreadInquiries,
    unreadContact,
  ] = await Promise.all([
    countOnboardingQueue(['in_review', 'paid_awaiting_activation']),
    countOnboardingQueue(['in_review']),
    countOnboardingQueue(['paid_awaiting_activation']),
    countOf('gift_review_requests', (q) => q.eq('status', 'pending')),
    countOf('location_profile_change_requests', (q) => q.eq('status', 'pending')),
    countOf('gift_change_requests', (q) => q.eq('status', 'pending')),
    countOf('account_deletion_requests', (q) => q.eq('status', 'pending')),
    countOf('location_deletion_requests', (q) => q.eq('status', 'pending')),
    countOf('partner_payout_details', (q) => q.eq('verification_status', 'pending_review')),
    countOf('payout_batches', (q) => q.eq('status', 'pending')),
    countOf('lg_payout_batches', (q) => q.eq('status', 'pending')),
    countOf('gift_instances', (q) => q.eq('status', 'delivery_failed')),
    countOf('payments', (q) => q.eq('product', 'lg_gift').in('status', ['failed', 'canceled', 'expired'])),
    countOf('payments', (q) => q.eq('product', 'lg_gift').eq('status', 'pending').is('gift_instance_id', null).not('lg_processing_failed_at', 'is', null)),
    countOf('inquiry_submissions', (q) => q.eq('read', false)),
    countOf('contact_submissions', (q) => q.eq('read', false)),
  ]);

  return {
    onboarding_reviews: onboardingReviews,
    // Same two states split apart (Admin cleanup, client review 2023-10-26):
    // each dashboard card opens the queue filtered to exactly its own status.
    onboarding_in_review: onboardingInReview,
    onboarding_awaiting_activation: onboardingAwaitingActivation,
    gift_reviews: giftReviews,
    profile_changes: profileChanges,
    gift_changes: giftChanges,
    deletion_requests: accountDeletions + locationDeletions,
    payout_details_pending_review: payoutDetailsPending,
    lc_payouts_pending: lcPayoutsPending,
    lg_payouts_pending: lgPayoutsPending,
    lg_delivery_failed: lgDeliveryFailed,
    lg_payment_issues: lgPaymentIssues,
    lg_stuck_payments: lgStuckPayments,
    unread_inquiries: unreadInquiries,
    unread_contact: unreadContact,
  };
}
