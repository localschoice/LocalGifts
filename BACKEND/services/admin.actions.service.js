/**
 * services/admin.actions.service.js
 *
 * Admin cleanup (client review 2023-10-26, Admin 1.0 "Action Center"): ONE work queue of the
 * tasks an admin can actually act on right now, across modules. Nothing informational, nothing
 * that is waiting on someone else, and exactly one task per source record (so no duplicates).
 *
 *   task = { id, type, category, priority, title, subtitle, reason, since, age_days, href }
 *
 * `href` is relative to the admin portal root (the UI prefixes /lg-admin or /admin).
 * Every task is derived from the same status columns the module's own list already filters on,
 * so a task disappears the moment its record is handled (no separate queue table to drift).
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { listOnboardingReviewQueue } from './admin.onboardingReviews.service.js';

const DAY_MS = 86400000;
// Anything waiting longer than this becomes urgent whatever its type.
const OVERDUE_DAYS = 7;

export const ACTION_CATEGORY = {
  REVIEWS: 'reviews',
  ACTIVATIONS: 'activations',
  PAYOUTS: 'payouts',
  ISSUES: 'issues',
};

const euros = (cents) => `€${((cents ?? 0) / 100).toFixed(2)}`;

function task({ type, recordId, category, urgent = false, title, subtitle, reason, since, href }) {
  const sinceMs = since ? new Date(since).getTime() : null;
  const ageDays = sinceMs != null ? Math.max(0, Math.floor((Date.now() - sinceMs) / DAY_MS)) : null;
  return {
    id: `${type}:${recordId}`,
    type,
    category,
    priority: urgent || (ageDays != null && ageDays >= OVERDUE_DAYS) ? 'urgent' : 'normal',
    title,
    subtitle,
    reason,
    since: since ?? null,
    age_days: ageDays,
    href,
  };
}

function check(res) {
  if (res.error) throw res.error;
  return res.data ?? [];
}

export async function getActionQueue() {
  const [
    inReview,
    goLive,
    giftReviews,
    profileChanges,
    giftChanges,
    payoutBatches,
    payoutDetails,
    failedDeliveries,
    refundLocks,
  ] = await Promise.all([
    listOnboardingReviewQueue({ onboardingStatus: 'in_review', limit: 200 }),
    listOnboardingReviewQueue({ onboardingStatus: 'paid_awaiting_activation', limit: 200 }),
    supabaseAdmin
      .from('gift_review_requests')
      .select('id, requested_at, gift:gifts(title_en, title_nl), partner:partners(name)')
      .eq('status', 'pending')
      .then(check),
    supabaseAdmin
      .from('location_profile_change_requests')
      .select('id, requested_at, location:locations(name), partner:partners(name)')
      .eq('status', 'pending')
      .then(check),
    supabaseAdmin
      .from('gift_change_requests')
      .select('id, requested_at, gift:gifts(title_en, title_nl), partner:partners(name)')
      .eq('status', 'pending')
      .then(check),
    supabaseAdmin
      .from('lg_payout_batches')
      .select('id, partner_id, created_at, requested_at, requested_by_partner, payable_cents, partner:partners(name)')
      .eq('status', 'pending')
      .then(check),
    supabaseAdmin
      .from('partner_payout_details')
      .select('partner_id, updated_at, partner:partners(name)')
      .eq('verification_status', 'pending_review')
      .then(check),
    supabaseAdmin
      .from('gift_instances')
      .select('id, gift_id_public, updated_at, delivery_last_error, buyer_email, gift:gifts(title_en, title_nl), location:locations(name)')
      .eq('status', 'delivery_failed')
      .order('updated_at', { ascending: true })
      .limit(100)
      .then(check),
    supabaseAdmin
      .from('gift_instances')
      .select('id, gift_id_public, refund_lock, refund_locked_at, gift:gifts(title_en, title_nl), location:locations(name)')
      .not('refund_lock', 'is', null)
      .order('refund_locked_at', { ascending: true })
      .limit(100)
      .then(check),
  ]);

  const tasks = [];

  for (const r of inReview.data) {
    tasks.push(task({
      type: 'business_review', recordId: r.partner_id, category: ACTION_CATEGORY.REVIEWS,
      title: 'Review business application', subtitle: r.partner_name,
      reason: 'Business and first Gift are waiting for a decision.',
      since: r.review.submitted_at, href: `/onboarding/${r.partner_id}`,
    }));
  }
  for (const r of goLive.data) {
    tasks.push(task({
      type: 'go_live', recordId: r.partner_id, category: ACTION_CATEGORY.ACTIVATIONS, urgent: true,
      title: 'Confirm Go Live', subtitle: r.partner_name,
      reason: 'Approved and paid. The business stays hidden until you confirm.',
      since: r.review.submitted_at, href: `/onboarding/${r.partner_id}`,
    }));
  }
  for (const r of giftReviews) {
    tasks.push(task({
      type: 'gift_review', recordId: r.id, category: ACTION_CATEGORY.REVIEWS,
      title: 'Review Gift', subtitle: `${r.gift?.title_en ?? r.gift?.title_nl ?? 'Gift'} · ${r.partner?.name ?? ''}`.trim(),
      reason: 'A Gift is waiting for approval before it goes live.',
      since: r.requested_at, href: `/gifts?tab=gift-reviews&status=pending&review=${r.id}`,
    }));
  }
  for (const r of profileChanges) {
    tasks.push(task({
      type: 'profile_change', recordId: r.id, category: ACTION_CATEGORY.REVIEWS,
      title: 'Review business info change', subtitle: r.location?.name ?? r.partner?.name,
      reason: 'The business asked to change material details (name, address, ...).',
      since: r.requested_at, href: `/profile-changes/${r.id}`,
    }));
  }
  for (const r of giftChanges) {
    tasks.push(task({
      type: 'gift_change', recordId: r.id, category: ACTION_CATEGORY.REVIEWS,
      title: 'Review Gift change', subtitle: `${r.gift?.title_en ?? r.gift?.title_nl ?? 'Gift'} · ${r.partner?.name ?? ''}`.trim(),
      reason: 'The business asked to change a live Gift (price, value, ...).',
      since: r.requested_at, href: `/gift-changes/${r.id}`,
    }));
  }
  for (const r of payoutBatches) {
    tasks.push(task({
      type: 'payout', recordId: r.id, category: ACTION_CATEGORY.PAYOUTS, urgent: !!r.requested_by_partner,
      title: r.requested_by_partner ? 'Payout requested' : 'Payout awaiting transfer',
      subtitle: `${r.partner?.name ?? ''} · ${euros(r.payable_cents)}`.trim(),
      reason: r.requested_by_partner
        ? 'The business requested this payout. Check the balance, transfer it and mark it paid.'
        : 'A payout batch was created. Transfer the money and mark it paid.',
      since: r.requested_at ?? r.created_at, href: `/payouts?partner=${r.partner_id}`,
    }));
  }
  for (const r of payoutDetails) {
    tasks.push(task({
      type: 'payout_details', recordId: r.partner_id, category: ACTION_CATEGORY.PAYOUTS, urgent: true,
      title: 'Verify bank details', subtitle: r.partner?.name,
      reason: 'No payout can be made until the bank account is verified.',
      since: r.updated_at, href: `/payouts?partner=${r.partner_id}`,
    }));
  }
  for (const r of failedDeliveries) {
    tasks.push(task({
      type: 'delivery_failed', recordId: r.id, category: ACTION_CATEGORY.ISSUES, urgent: true,
      title: 'Gift delivery failed',
      subtitle: `${r.gift?.title_en ?? r.gift?.title_nl ?? 'Gift'} · ${r.location?.name ?? ''} · ${r.gift_id_public}`,
      reason: r.delivery_last_error ? `Delivery error: ${r.delivery_last_error}` : 'The recipient email could not be delivered. Correct the address or resend.',
      since: r.updated_at, href: `/gifts?tab=deliveries&view=failed&instance=${r.id}`,
    }));
  }

  // Voucher 1.0: a locked Gift cannot be used. A failed refund waits for a decision; a pending one only for Mollie, so it is not urgent.
  for (const r of refundLocks) {
    const failed = r.refund_lock === 'failed';
    const chargeback = r.refund_lock === 'chargeback'; // services/lg.chargeback.service.js
    tasks.push(task({
      type: chargeback ? 'chargeback' : failed ? 'refund_failed' : 'refund_pending', recordId: r.id, category: ACTION_CATEGORY.ISSUES, urgent: failed || chargeback,
      title: chargeback ? 'Chargeback' : failed ? 'Refund failed' : 'Refund pending',
      subtitle: `${r.gift?.title_en ?? r.gift?.title_nl ?? 'Gift'} · ${r.location?.name ?? ''} · ${r.gift_id_public}`,
      reason: chargeback
        ? "The buyer's bank took the payment back. The Gift is on hold; it is released automatically if Mollie reverses the chargeback. Contact the business if part of it was already used."
        : failed ? 'The refund did not go through. The Gift stays locked until you retry or release it.' : 'Mollie has not confirmed this refund yet. The Gift stays locked until it does.',
      since: r.refund_locked_at, href: `/gifts?instance=${r.id}`,
    }));
  }

  // Urgent first, then the longest-waiting; a stable tie-break keeps the order deterministic.
  tasks.sort((a, b) =>
    (a.priority === 'urgent' ? 0 : 1) - (b.priority === 'urgent' ? 0 : 1)
    || (b.age_days ?? 0) - (a.age_days ?? 0)
    || a.id.localeCompare(b.id));

  const counts = { total: tasks.length, urgent: tasks.filter((t) => t.priority === 'urgent').length };
  for (const c of Object.values(ACTION_CATEGORY)) counts[c] = tasks.filter((t) => t.category === c).length;

  return { tasks, counts };
}
