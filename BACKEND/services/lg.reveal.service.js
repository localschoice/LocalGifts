/**
 * services/lg.reveal.service.js
 *
 * Data layer for GET /api/lg/reveal/:secure_token — the recipient reveal
 * page. Viewing needs no account, no claim, no activation (brief §5) —
 * access is entirely controlled by the secure_token being unguessable, same
 * as passes. TASK 20 (Part 4, RCV-02) adds `claimGiftInstance` below — an
 * explicit, signed-in-only action that ATTACHES a viewed gift to an
 * account; viewing itself is unchanged and still requires no account.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { GIFT_INSTANCE_STATUS } from '../constants/localgifts.js';
import { createActivity } from './activity.service.js';
import { isBusinessAccount } from '../lib/businessAccount.js';
import { ACTIVITY_TYPE } from '../constants/activities.js';
import { resolveVoucherStatus, VOUCHER_STATUS } from '../constants/voucher.js';
import { giftLinkAccess, revokeReceiptSessions, RECEIPT_ACCESS } from './lg.giftReceiptCode.service.js';

// Statuses that mean "this gift has been through delivery at least once" —
// anything earlier (scheduled, not yet due) must not reveal its contents.
const REVEALABLE_STATUSES = [
  GIFT_INSTANCE_STATUS.DELIVERED,
  GIFT_INSTANCE_STATUS.PARTIALLY_REDEEMED,
  GIFT_INSTANCE_STATUS.REDEEMED,
  GIFT_INSTANCE_STATUS.EXPIRED,
  GIFT_INSTANCE_STATUS.DELIVERY_FAILED, // gift itself still valid per brief §6, just email retry pending
];

// Pre-launch QA fix (point 18) — the real single source of truth for "has
// this gift been through delivery at least once," exported so
// controllers/lg.public.controller.js can gate its OWN branching on the
// exact same list instead of maintaining a second, narrower one
// (`DEAD_STATUSES`, which only covered refunded/cancelled) that let a
// `scheduled` instance fall through to the full-detail/QR-generating
// branch — a real, live-confirmed premature reveal (the redemption QR was
// generated and returned before the gift's own scheduled delivery time).
export function isRevealable(status) {
  return REVEALABLE_STATUSES.includes(status);
}

/**
 * Fetches the reveal payload for a gift instance by its private secure_token.
 * Returns null only if the token itself doesn't exist at all.
 *
 * ⚠️ TASK 26 correction (Part A — a real distinguishability gap, confirmed
 * live before fixing): this used to also return null for a refunded/
 * cancelled instance — the EXACT SAME response as a genuinely nonexistent
 * token, which spec §10/§16 explicitly forbids ("Invalid, expired, refunded
 * and already-used links resolve to their supplied read-only state
 * screens... they never fall through to a generic 404"). `expired` and
 * `redeemed` were already fine — both are in REVEALABLE_STATUSES below and
 * already returned full data with a real `status` field the frontend could
 * branch on; only refunded/cancelled had this gap. Fixed by returning a
 * MINIMAL payload for any real-but-not-fully-revealable status instead of
 * null — title/location only, deliberately omitting `personal_message`/
 * `value_cents`/`balance_cents`/`recipient_name` (a refunded gift's value
 * is moot, and there's no reason to keep exposing a private message once
 * it's dead). `scheduled`/`active` are handled the same defensive way even
 * though this task's own investigation (jobs/lgScheduledDelivery.js only
 * ever emails a secure_token AFTER `markGiftInstanceDelivered` runs)
 * confirms a recipient can't practically reach a still-scheduled reveal
 * link — never fall through to the misleading "invalid link" page if this
 * assumption is ever wrong.
 *
 * ⚠️ Follow-up correction, same task: `gift.image_url` (the gift's own
 * dedicated photo — same field Gift Detail's `getPublishedGiftById`
 * already selects) was missing from this query entirely, so the frontend
 * had no choice but to fall back to `location.images[0]` (the business's
 * generic venue photo) for every reveal screen — a real gift, e.g. "Dinner
 * for Two", was showing a photo of the restaurant's dining room rather
 * than the gift's own image. Added to the select; RevealScreen.jsx now
 * prefers `gift.image_url`, falling back to the location photo only when
 * a gift genuinely has none set.
 *
 * Client doc "LG - Review" point 6 ("Add a 'For Myself' Opening Page
 * Variant") — `is_gift` added to the select. Previously absent entirely
 * (confirmed: this function had no `is_gift` restriction OR field at all);
 * the frontend could only infer a self-purchase indirectly from
 * `recipient_name` being null, which the client's own explicit instruction
 * ("select this variant automatically from the existing purchase choice")
 * calls for reading directly instead.
 *
 * @param {string} token
 * @returns {Promise<object|null>} full row (REVEALABLE_STATUSES) | minimal {status, gift_id_public, type, gift, location} (real-but-dead) | null (token doesn't exist)
 */
export async function getRevealByToken(token) {
  const { data, error } = await supabaseAdmin
    .from('gift_instances')
    .select(`
      id,
      gift_id_public,
      gift_code,
      type,
      is_gift,
      delivery_mode,
      buyer_name,
      sender_name,
      recipient_name,
      recipient_email,
      personal_message,
      video_message_url,
      occasion,
      revealed_at,
      value_cents,
      balance_cents,
      status,
      card_style,
      card_template_id,
      card_title,
      card_subtitle,
      card_content_version,
      card_template:gift_card_templates(code, theme),
      wrapped_story_id,
      expires_at,
      delivered_at,
      refunded_at,
      recipient_profile_id,
      buyer_profile_id,
      gift:gifts(title_nl, title_en, description_nl, description_en, offer_conditions_nl, offer_conditions_en, image_url),
      location:locations(id, name, address, coordinates, images, city:cities(name)),
      payment:payments!gift_instances_payment_id_fkey(locale)
    `)
    .eq('secure_token', token)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;
  if (REVEALABLE_STATUSES.includes(data.status)) return data;

  return {
    id: data.id,
    status: data.status,
    gift_id_public: data.gift_id_public,
    gift_code: data.gift_code,
    type: data.type,
    gift: data.gift,
    location: data.location,
    payment: data.payment,
    // Gift security (7 Dec 2026): what the link access rule needs (lg.giftReceiptCode.service.js:giftLinkAccess); never sent as is.
    is_gift: data.is_gift,
    delivery_mode: data.delivery_mode,
    recipient_profile_id: data.recipient_profile_id,
    buyer_profile_id: data.buyer_profile_id,
    recipient_email: data.recipient_email,
    expires_at: data.expires_at,
    // ⚠️ Manager-verification correction (2026-09-04): TASK 26's own
    // KNOWN_ISSUES.md #14 claimed no refunded_at/equivalent column exists
    // anywhere in the schema — false. `refunded_at timestamptz` is a real
    // column (117_localgifts_core.sql:78), already written by
    // lg.refund.service.js on every refund. `cancelled_at` genuinely does
    // not exist (that half of the original claim was accurate). Wired
    // through here the same way redeemed_at already is, immediately below.
    refunded_at: data.refunded_at ?? null,
  };
}

/**
 * RCV-02 (TASK 20, Part 4) — claims a received gift into a signed-in
 * customer's account, so it shows up in their My Gifts list
 * (services/lg.customer.service.js:listMyGifts).
 *
 * Ownership rule, decided and stated (spec §10: "attach only when the
 * authenticated email matches the recipient email OR the secure claim flow
 * explicitly validates ownership" — two alternative proofs, not one):
 * **possessing a valid secure_token while signed in is itself treated as
 * "the secure claim flow explicitly validating ownership," independent of
 * whether the account's email matches recipient_email.** Reasoning:
 * `lg.reveal.service.js`'s own existing header comment already establishes
 * this token as the sole access control for VIEWING a gift ("access is
 * entirely controlled by the secure_token being unguessable, same as
 * passes") — a 64-hex, cryptographically unguessable value only ever
 * reaches someone via the private recipient email or, for a buyer's own
 * "For Myself" purchase, the confirmation page. A real, legitimate scenario
 * this covers: a recipient forwards the email containing their gift link to
 * a personal account registered under a different address than the one the
 * gift was sent to — they clearly have legitimate access via the link, and
 * an email-match-only rule would incorrectly lock them out of claiming
 * their own gift. Requiring email match ON TOP of token possession would be
 * strictly redundant given the token's own security properties, and would
 * conflict with the spec's own "OR" wording, which explicitly treats these
 * as two independent, either-is-sufficient proofs.
 *
 * Idempotent: claiming an already-claimed-by-the-SAME-account gift is a
 * no-op success (`outcome: 'already_claimed_by_you'`). Claiming one already
 * claimed by a DIFFERENT account is rejected, not silently reassigned
 * (`outcome: 'claimed_by_another_account'` — the controller turns this into
 * 409, never silently overwrites `recipient_profile_id`). This also
 * confirms §10's "reopening a valid claimed link opens the current
 * canonical Gift state rather than creating another Gift" by construction —
 * claiming only ever sets a column on the existing row via `.eq('id', ...)`,
 * it never inserts a new `gift_instances` row.
 *
 * @returns {Promise<{ outcome: 'not_found'|'already_claimed_by_you'|'claimed_by_another_account'|'claimed', id?: string }>}
 */
export async function claimGiftInstance(token, customerId, customerEmail = null, { accessToken = null } = {}) {
  const { data, error } = await supabaseAdmin
    .from('gift_instances')
    .select('id, status, recipient_profile_id, is_gift, buyer_profile_id, recipient_email, delivery_mode, expires_at')
    .eq('secure_token', token)
    .maybeSingle();

  if (error) throw error;
  // Same visibility gate as viewing — an invalid/not-yet-revealable token
  // must not leak whether it exists at all, same posture getRevealByToken uses.
  if (!data || !REVEALABLE_STATUSES.includes(data.status)) return { outcome: 'not_found' };

  if (data.recipient_profile_id === customerId) {
    return { outcome: 'already_claimed_by_you', id: data.id };
  }
  // #70: a business account never takes a Gift into its own account (staff opening the Gift link at the counter). The recipient's
  // protection is unchanged; the business redeems through the authenticated staff check instead.
  if (await isBusinessAccount(customerId)) return { outcome: 'business_account' };
  // Review #21 (Prevent sender redemption): the SENDER of a Gift must not be
  // able to claim it into their own account - that would hand them the
  // recipient's QR/code via My Gifts. (A Gift the sender addressed to their
  // own email is a legitimate self-addressed gift, so that case is allowed.)
  if (data.is_gift && data.buyer_profile_id === customerId
      && (data.recipient_email ?? '').trim().toLowerCase() !== (customerEmail ?? '').trim().toLowerCase()) {
    return { outcome: 'sender_cannot_claim' };
  }
  if (data.recipient_profile_id) {
    return { outcome: 'claimed_by_another_account' };
  }
  // Gift security (7 Dec 2026): a shared Gift with a Receipt code is only saved by someone who entered the code on this device (a valid
  // code session, which survives signing in / signing up). Gifts without a code are saved exactly as before.
  if ((await giftLinkAccess(data, { accessToken })).access !== RECEIPT_ACCESS.OPEN) return { outcome: 'receipt_code_required' };

  const { data: updated, error: updateErr } = await supabaseAdmin
    .from('gift_instances')
    .update({ recipient_profile_id: customerId })
    .eq('id', data.id)
    .is('recipient_profile_id', null) // race guard — closes the window between the SELECT above and this UPDATE, same pattern as lg.checkout.service.js/lg.review.service.js's own claim/submit races
    .select('id')
    .maybeSingle();

  if (updateErr) throw updateErr;
  if (!updated) return { outcome: 'claimed_by_another_account' }; // lost the race to a concurrent claim

  // Saved: ownership now decides who sees the Gift, so the guest device sessions end (the code no longer opens it either).
  await revokeReceiptSessions(updated.id).catch((err) => console.error('[lg.reveal.service] revoking receipt sessions failed (non-fatal):', err.message));

  createActivity({
    customerId,
    type: ACTIVITY_TYPE.LG_GIFT_CLAIMED,
    title: 'Gift added to My Gifts',
    description: 'A received Localgift is now saved to your account',
    metadata: { gift_instance_id: updated.id },
  }).catch((err) => console.error('[lg.reveal.service] claimGiftInstance activity log failed (non-fatal):', err.message));

  return { outcome: 'claimed', id: updated.id };
}

/**
 * Pre-launch QA fix (point 21) — real gap found: `claimGiftInstance` above
 * only ever runs when the recipient revisits their original reveal link
 * while signed in. A recipient who reveals a gift as a guest, then
 * independently registers or logs in later (same email, but never reopens
 * the email/link) had no path to `recipient_profile_id` ever being set — the
 * gift would never appear in My Gifts. `claimGuestGiftPurchases` already
 * does the equivalent for the BUYER side (`buyer_email` -> `buyer_profile_id`
 * on every register/login); this is the same pattern for the recipient side.
 *
 * Gated to REVEALABLE_STATUSES for the same reason viewing/claiming already
 * is — a not-yet-delivered (scheduled) gift must not become attached/visible
 * early just because the recipient happens to sign up first.
 */
export async function claimGuestReceivedGifts(customerId, email) {
  try {
    const normalizedEmail = email.trim().toLowerCase();

    const { data: claimed, error } = await supabaseAdmin
      .from('gift_instances')
      .update({ recipient_profile_id: customerId })
      .eq('recipient_email', normalizedEmail)
      .is('recipient_profile_id', null)
      .in('status', REVEALABLE_STATUSES)
      .select('id, gift_id_public, gift:gifts(title_nl)');

    if (error) throw error;
    if (!claimed?.length) return 0;

    console.log(`[lg.reveal] Claimed ${claimed.length} received gift(s) for customer ${customerId}`);

    for (const instance of claimed) {
      createActivity({
        customerId,
        type: ACTIVITY_TYPE.LG_GIFT_CLAIMED,
        title: 'Gift added to My Gifts',
        description: instance.gift?.title_nl ?? 'A received Localgift is now saved to your account',
        metadata: { gift_id_public: instance.gift_id_public },
      }).catch((err) => console.error('[lg.reveal.service] claimGuestReceivedGifts activity log failed (non-fatal):', err.message));
    }

    return claimed.length;
  } catch (err) {
    console.error('[lg.reveal.service] claimGuestReceivedGifts error (silent):', err.message);
    return 0;
  }
}

/**
 * Review-doc item 5 ("Modern Email Templates") E12 "Gift Revealed" —
 * records the recipient's FIRST real reveal (controllers/lg.public.
 * controller.js:getReveal, the full-payload endpoint only hit once the
 * recipient explicitly taps "Unwrap your gift", never the teaser). The
 * `revealed_at IS NULL` guard makes this atomic and idempotent — a repeat
 * visit (reopening the same link later) updates nothing and returns false,
 * so the caller knows not to re-send the "Gift Revealed" email.
 *
 * @param {string} instanceId
 * @returns {Promise<boolean>} true only on the transition that actually set revealed_at
 */
export async function markGiftRevealed(instanceId) {
  const { data, error } = await supabaseAdmin
    .from('gift_instances')
    .update({ revealed_at: new Date().toISOString() })
    .eq('id', instanceId)
    .is('revealed_at', null)
    .select('id')
    .maybeSingle();

  if (error) throw error;
  return !!data;
}

// Review-doc item 5 E13 "Unopened Reminder" — no window was specified by
// the client's mockup (just "a reminder"); 3 days after delivery is a
// reasonable one-time default, not a spec'd number — disclosed as a
// judgment call, easy to change in one place if the client wants different.
const UNOPENED_REMINDER_DELAY_DAYS = 3;
// A2: a reminder is a gentle nudge shortly after delivery. Without this a first run of the job would remind every old unopened Gift at once.
const UNOPENED_REMINDER_MAX_AGE_DAYS = 30;

/**
 * jobs/lgUnopenedReminder.js's own candidate query — a gift genuinely
 * delivered, never revealed, never reminded before, and past the delay
 * window. Scoped to `status = 'delivered'` only (not the full
 * REVEALABLE_STATUSES list) — redemption requires the real QR code, which
 * only the full `getReveal` payload ever returns, so a redeemed/expired
 * instance with no `revealed_at` would be a contradiction, not a real
 * candidate.
 */
export async function getUnopenedReminderCandidates() {
  const cutoff = new Date(Date.now() - UNOPENED_REMINDER_DELAY_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const floor = new Date(Date.now() - UNOPENED_REMINDER_MAX_AGE_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const { data, error } = await supabaseAdmin
    .from('gift_instances')
    .select('id, status, expires_at, refund_lock, is_gift, delivery_mode, occasion, secure_token, sender_name, buyer_name, recipient_name, recipient_email, delivered_at, payment:payments!gift_instances_payment_id_fkey(locale)')
    .eq('status', 'delivered')
    .is('revealed_at', null)
    .is('reminder_sent_at', null)
    .is('refund_lock', null)
    .eq('is_gift', true)
    .not('recipient_email', 'is', null)
    .lte('delivered_at', cutoff)
    .gte('delivered_at', floor);

  if (error) throw error;
  // Filtered here rather than in the query: delivery_mode and expires_at may be NULL on older rows, and SQL would then drop them silently.
  return (data ?? []).filter((row) => row.delivery_mode !== 'share' && resolveVoucherStatus(row).status === VOUCHER_STATUS.ACTIVE);
}

/**
 * Claims the one-time unopened-gift reminder, BEFORE sending — same atomic `reminder_sent_at IS NULL` guard shape as `markGiftRevealed` above,
 * so of any overlapping runs exactly one sends. The state is re-checked in the same UPDATE: a Gift opened, refunded or bounced since the
 * candidate query is not claimed, so it is not reminded.
 */
export async function markUnopenedReminderSent(instanceId) {
  const { data, error } = await supabaseAdmin
    .from('gift_instances')
    .update({ reminder_sent_at: new Date().toISOString() })
    .eq('id', instanceId)
    .eq('status', 'delivered')
    .is('reminder_sent_at', null)
    .is('revealed_at', null)
    .is('refund_lock', null)
    .select('id')
    .maybeSingle();

  if (error) throw error;
  return !!data;
}

/** Gives the claim back after a failed send, so the next sweep tries again. */
export async function releaseUnopenedReminder(instanceId) {
  const { error } = await supabaseAdmin.from('gift_instances').update({ reminder_sent_at: null }).eq('id', instanceId);
  if (error) throw error;
}
