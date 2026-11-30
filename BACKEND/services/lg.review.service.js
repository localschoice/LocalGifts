/**
 * services/lg.review.service.js
 *
 * Data layer for the post-redemption review flow (brief §9). The invite row
 * is created by services/lg.scan.service.js after the first successful
 * redemption (client answer 5, 30 Nov 2026: then again after the 3rd, 5th, ...
 * of a Gift used in parts); its email follows after REVIEW_INVITE_DELAY_HOURS, sent by
 * jobs/lgReviewInvites.js. Entirely separate from redemption; never blocks
 * or complicates it.
 *
 * TASK 19 — Review Shape Resolution: the customer-facing submission shape
 * now matches spec §14/§20.5 exactly (one 1-5 rating + Yes/No + optional
 * ≤250-char comment) instead of requiring all four legacy rating columns,
 * and resubmission is now rejected instead of silently overwriting (fixes
 * the REV-03 conflict docs/LG_USER_GAP_ANALYSIS.md's open question #1
 * confirmed). See controllers/lg.review.controller.js for the validation
 * layer this pairs with.
 */

import { nanoid } from 'nanoid';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { GIFT_INSTANCE_STATUS, REVIEW_INVITE_DELAY_HOURS, REVIEW_INVITE_MAX_AGE_DAYS } from '../constants/localgifts.js';

/**
 * Who holds this Gift, and so who may hear about its use: the recipient, or the buyer of a Gift for themselves. A Gift the buyer shared as a
 * link has no recipient address until the holder saves it to an account; until then this is null, never the buyer, who did not use it.
 */
export async function resolveGiftHolderEmail(instance) {
  if (!instance.is_gift) return instance.buyer_email ?? null;
  if (instance.recipient_email) return instance.recipient_email;
  if (!instance.recipient_profile_id) return null;
  const { data } = await supabaseAdmin.from('profiles').select('email').eq('id', instance.recipient_profile_id).maybeSingle();
  return data?.email ?? null;
}

/** Postgres / PostgREST codes for a column that does not exist (migration 247 not applied yet). */
const MISSING_COLUMN = ['42703', 'PGRST204'];
const missingColumn = (error) => !!error && MISSING_COLUMN.includes(error.code);

/**
 * Client answer 5 (30 Nov 2026): an invitation follows the 1st successful redemption of a Gift, partial or full, and then the 3rd, 5th, ...
 * successful redemption of a Gift that is used in parts. It stops once the holder reviewed this business. Never a purchase or an opening.
 * @param {number} successfulRedemptions - successful redemptions of this Gift so far, the current one included
 */
export function isReviewInviteRedemption(successfulRedemptions) {
  return Number.isInteger(successfulRedemptions) && successfulRedemptions >= 1 && successfulRedemptions % 2 === 1;
}

async function countSuccessfulRedemptions(instanceId) {
  const { count, error } = await supabaseAdmin
    .from('gift_redemptions')
    .select('id', { count: 'exact', head: true })
    .eq('gift_instance_id', instanceId)
    .eq('result', 'success');
  if (error) throw error;
  return count ?? 0;
}

/**
 * Called after every successful redemption. On an invitation redemption (see isReviewInviteRedemption) the Gift's one review row (UNIQUE
 * gift_instance_id) is created, or re-armed for the next invitation: `invite_due_at` = now, `invite_sent_at` cleared. The job sends the email
 * after REVIEW_INVITE_DELAY_HOURS. A submitted review is never re-armed. The in-app "leave a review" link works from the first redemption.
 * Without migration 247 only the first invitation is created (as before, created_at is then the delay basis). Fire-and-forget.
 */
export async function queueReviewInvite(instance) {
  try {
    const redemptions = await countSuccessfulRedemptions(instance.id);
    if (!isReviewInviteRedemption(redemptions)) return;
    const now = new Date().toISOString();
    const { data: existing, error: readErr } = await supabaseAdmin
      .from('gift_reviews')
      .select('id, submitted_at')
      .eq('gift_instance_id', instance.id)
      .maybeSingle();
    if (readErr) throw readErr;

    if (!existing) {
      const row = { gift_instance_id: instance.id, location_id: instance.location_id, review_token: nanoid(24) };
      let { error } = await supabaseAdmin.from('gift_reviews').insert({ ...row, invite_due_at: now });
      if (missingColumn(error)) ({ error } = await supabaseAdmin.from('gift_reviews').insert(row));
      if (error && error.code !== '23505') throw error;
      if (!error) return;
    }
    // An existing row: re-arm it for this invitation (a row created by the Store Page link, or the one from an earlier invitation).
    const { error } = await supabaseAdmin
      .from('gift_reviews')
      .update({ invite_due_at: now, invite_sent_at: null })
      .eq('gift_instance_id', instance.id)
      .is('submitted_at', null);
    if (missingColumn(error)) return;
    if (error) throw error;
  } catch (err) {
    console.error('[lg.review] queueReviewInvite error (silent):', err.message);
  }
}

const DUE_FIELDS = `
  id, review_token, created_at, location_id,
  gift_instance:gift_instances(
    id, status, refund_lock, is_gift, buyer_email, buyer_name, buyer_profile_id, recipient_email, recipient_name, recipient_profile_id,
    location:locations(name), payment:payments!gift_instances_payment_id_fkey(locale)
  )
`;

/**
 * The holder of a Gift as { profileId, email }: the recipient, or the buyer of a Gift for themselves (same rule as resolveGiftHolderEmail).
 */
function holderOf(instance) {
  if (!instance) return { profileId: null, email: null };
  if (!instance.is_gift) return { profileId: instance.buyer_profile_id ?? null, email: instance.buyer_email?.trim().toLowerCase() || null };
  return { profileId: instance.recipient_profile_id ?? null, email: instance.recipient_email?.trim().toLowerCase() || null };
}

/** True when this holder already submitted a review for this business, through any of their Gifts there. */
export async function holderReviewedLocation(instance, locationId) {
  const me = holderOf(instance);
  if (!locationId || (!me.profileId && !me.email)) return false;
  const { data, error } = await supabaseAdmin
    .from('gift_reviews')
    .select('id, submitted_at, gift_instance:gift_instances(id, is_gift, buyer_email, buyer_profile_id, recipient_email, recipient_profile_id)')
    .eq('location_id', locationId)
    .not('submitted_at', 'is', null);
  if (error) throw error;
  return (data ?? []).some((row) => {
    if (!row.submitted_at) return false;
    const other = holderOf(row.gift_instance);
    return (me.profileId && other.profileId === me.profileId) || (me.email && other.email === me.email);
  });
}

/**
 * Invites past the delay and not yet sent, for a Gift that is (partly) used and has no refund open. Rows whose invitation is older than the
 * maximum age are left alone, as are holders who already reviewed this business. Before migration 247 the delay counts from created_at.
 */
export async function getDueReviewInvites() {
  const now = Date.now();
  const dueBefore = new Date(now - REVIEW_INVITE_DELAY_HOURS * 60 * 60 * 1000).toISOString();
  const notBefore = new Date(now - REVIEW_INVITE_MAX_AGE_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const query = (column) => supabaseAdmin
    .from('gift_reviews')
    .select(DUE_FIELDS)
    .is('invite_sent_at', null)
    .is('submitted_at', null)
    .lte(column, dueBefore)
    .gte(column, notBefore);
  let { data, error } = await query('invite_due_at');
  if (missingColumn(error)) ({ data, error } = await query('created_at'));
  if (error) throw error;
  const used = [GIFT_INSTANCE_STATUS.REDEEMED, GIFT_INSTANCE_STATUS.PARTIALLY_REDEEMED];
  const candidates = (data ?? []).filter((row) => used.includes(row.gift_instance?.status) && !row.gift_instance.refund_lock);
  const due = [];
  for (const row of candidates) {
    if (!(await holderReviewedLocation(row.gift_instance, row.location_id))) due.push(row);
  }
  return due;
}

/** Atomic: of overlapping runs exactly one owns the send. Also stops if the holder reviewed in-app in the meantime. */
export async function claimReviewInvite(reviewId) {
  const { data, error } = await supabaseAdmin
    .from('gift_reviews')
    .update({ invite_sent_at: new Date().toISOString() })
    .eq('id', reviewId)
    .is('invite_sent_at', null)
    .is('submitted_at', null)
    .select('id')
    .maybeSingle();
  if (error) throw error;
  return !!data;
}

/** Gives the claim back after a failed send, so the next sweep tries again. */
export async function releaseReviewInvite(reviewId) {
  const { error } = await supabaseAdmin.from('gift_reviews').update({ invite_sent_at: null }).eq('id', reviewId);
  if (error) throw error;
}

/**
 * Fetches review-form context by its public review_token — gift category
 * (drives the category-specific rating label on the frontend), image, and
 * location name. Returns null for an unknown token.
 *
 * TASK 30 (Part A) — a real, confirmed gap: this used to select neither
 * `gifts.image_url` (mock 036's header card shows the gift's real photo,
 * same field Gift Detail/My Gift Detail already select — no new column)
 * nor anything recording *when* the gift was used ("Used 25 Aug 2026").
 * `gift_instance_id` added to the select so the controller can look that up
 * via `lg.customer.service.js:getLatestRedemptionAt` — reusing the exact
 * same lookup two other screens already rely on for this, not a third
 * version of it.
 */
export async function getReviewContext(token) {
  const { data, error } = await supabaseAdmin
    .from('gift_reviews')
    .select(`
      id,
      gift_instance_id,
      submitted_at,
      price_quality_rating,
      category_quality_rating,
      service_rating,
      overall_rating,
      would_recommend,
      comment,
      location:locations(name),
      gift_instance:gift_instances(type, value_cents, gift:gifts(title_nl, title_en, category, image_url))
    `)
    .eq('review_token', token)
    .maybeSingle();

  if (error) throw error;
  return data;
}

/**
 * Submits a review for a redeemed gift.
 *
 * REV-03 fix: no longer "idempotent-safe by silent overwrite" — a review
 * invite may be submitted exactly once. `submitted_at IS NOT NULL` is
 * checked explicitly (a clear, distinguishable outcome the controller turns
 * into 409) AND re-checked in the UPDATE's own WHERE clause (`.is('submitted_at', null)`)
 * to close the race between the read and the write — two concurrent submits
 * for the same token can't both "win," same pattern
 * services/lg.checkout.service.js:updateCheckoutIntent uses for its own
 * open/not-open race (TASK 18). The `gift_instance_id` UNIQUE constraint on
 * `gift_reviews` is a second, DB-level backstop for "one review per
 * IssuedGift" — this guard is about a clear application-level signal on a
 * *second attempt against the same row*, not a replacement for that constraint.
 *
 * Customer-facing shape (spec §14/§20.5): only `overall_rating` (the
 * existing "headline" rating column every real consumer already reads —
 * services/business.lg.reviews.service.js:55-63's merchant aggregate
 * averages this one column, not all four) and `would_recommend` are
 * required. `price_quality_rating`/`category_quality_rating`/`service_rating`
 * are accepted if a caller sends them (harmless — the columns still exist
 * and are still read by merchant/admin surfaces) but are no longer required
 * by the customer-facing validation layer (see the controller). `comment`
 * (new, 129_gift_reviews_comment.sql) is optional, ≤250 chars — enforced at
 * both the controller (fail-fast 400) and the DB CHECK constraint.
 *
 * @returns {Promise<'not_found'|'already_submitted'|{ id: string }>}
 */
export async function submitReview(token, {
  price_quality_rating = null,
  category_quality_rating = null,
  service_rating = null,
  overall_rating,
  would_recommend,
  comment = null,
}) {
  const { data: current, error: fetchErr } = await supabaseAdmin
    .from('gift_reviews')
    .select('id, submitted_at')
    .eq('review_token', token)
    .maybeSingle();

  if (fetchErr) throw fetchErr;
  if (!current) return 'not_found';
  if (current.submitted_at) return 'already_submitted';

  const { data, error } = await supabaseAdmin
    .from('gift_reviews')
    .update({
      price_quality_rating,
      category_quality_rating,
      service_rating,
      overall_rating,
      would_recommend,
      comment,
      submitted_at: new Date().toISOString(),
    })
    .eq('review_token', token)
    .is('submitted_at', null) // race guard — see doc comment above
    .select('id')
    .maybeSingle();

  if (error) throw error;
  if (!data) return 'already_submitted'; // lost the race between the SELECT above and this UPDATE
  return data;
}

/**
 * Store Page "Schrijf een review" (client 27 Nov 2026, item 3): LocalGifts reviews stay verified (only someone who used a Gift here can
 * write one), but the way in no longer waits for the emailed invite or a fully used Gift. For the signed-in customer:
 *   sign_in       not signed in;
 *   no_used_gift  no Gift of theirs has been used at this business (partly or fully, not refunded);
 *   can_review    an open review for one of those Gifts (created now when the used Gift has none yet, e.g. a partly used Value Gift);
 *   reviewed      every used Gift here is already reviewed.
 * The review row created here does not send the invite email (that follows a redemption, jobs/lgReviewInvites.js).
 * @returns {Promise<{ state: string, review_token?: string }>}
 */
export async function getLocationReviewAccess(locationId, customerId) {
  if (!customerId) return { state: 'sign_in' };
  const { data: instances, error } = await supabaseAdmin
    .from('gift_instances')
    .select('id, location_id, status, refund_lock, is_gift, buyer_profile_id, recipient_profile_id')
    .eq('location_id', locationId)
    .in('status', [GIFT_INSTANCE_STATUS.PARTIALLY_REDEEMED, GIFT_INSTANCE_STATUS.REDEEMED])
    .or(`and(is_gift.eq.false,buyer_profile_id.eq.${customerId}),recipient_profile_id.eq.${customerId}`);
  if (error) throw error;
  // the holder only: the recipient, or the buyer of a Gift for themselves (same rule as My Gifts)
  const used = (instances ?? []).filter((i) => !i.refund_lock && (i.recipient_profile_id === customerId || (!i.is_gift && i.buyer_profile_id === customerId)));
  if (!used.length) return { state: 'no_used_gift' };

  const { data: reviews, error: revErr } = await supabaseAdmin
    .from('gift_reviews')
    .select('gift_instance_id, review_token, submitted_at')
    .in('gift_instance_id', used.map((i) => i.id));
  if (revErr) throw revErr;
  const open = (reviews ?? []).find((r) => !r.submitted_at);
  if (open) return { state: 'can_review', review_token: open.review_token };

  const reviewed = new Set((reviews ?? []).map((r) => r.gift_instance_id));
  const missing = used.find((i) => !reviewed.has(i.id));
  if (!missing) return { state: 'reviewed' };
  const token = nanoid(24);
  const { error: insErr } = await supabaseAdmin.from('gift_reviews').insert({ gift_instance_id: missing.id, location_id: locationId, review_token: token });
  if (insErr) {
    if (insErr.code !== '23505') throw insErr;
    // created at the same moment by a redemption: use that row
    const { data: row } = await supabaseAdmin.from('gift_reviews').select('review_token, submitted_at').eq('gift_instance_id', missing.id).maybeSingle();
    return row && !row.submitted_at ? { state: 'can_review', review_token: row.review_token } : { state: 'reviewed' };
  }
  return { state: 'can_review', review_token: token };
}
