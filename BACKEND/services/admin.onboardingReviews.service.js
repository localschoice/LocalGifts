/**
 * services/admin.onboardingReviews.service.js
 *
 * Onboarding Admin (Track 04, TASK 3) — Review Queue (list/triage view).
 *
 * A dedicated new file, not an extension of `admin.partners.service.js`'s
 * existing 4 onboarding functions — deliberate choice, documented per this
 * task's own brief: task 4 (Review Detail) and task 5 (Confirm Go Live UI)
 * will add several more admin-onboarding-specific read functions on top of
 * this one, and `admin.partners.service.js` already carries the full
 * generic Partners-directory surface (create/list/detail/toggle/invite)
 * plus TASK 1's 4 write actions — growing it further would make it the
 * kind of unboundedly-growing file this task's own brief warned against.
 * Same "give admin gets its own new section" precedent track 02 already
 * established (track 02 history).
 *
 * Deliberately does NOT use a DB view/migration for the "latest revision
 * per partner" join — this project's own established pattern for
 * admin-list aggregation (see `admin.partners.service.js:getAdminPartnerById`'s
 * in-JS rewards aggregation, and Give Admin track 02 TASK 4's own
 * "one bulk fetch, everything else derived in-memory" design) is to fetch
 * once and reduce in JS, which is a real, deliberate architectural choice
 * for this project's actual scale (well under a thousand partner rows),
 * not a shortcut. No migration needed for this task.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { REVIEW_LOCATION_FIELDS, REVIEW_GIFT_FIELDS } from './business.onboarding.service.js';
import { snapshotFieldsMatch, snapshotFieldDiffs } from './admin.partners.service.js';
import { AUDIT_ACTION } from '../constants/auditEvents.js';
import { getPayoutDetails } from './payout.service.js';
import { getStatus as getMollieStatus } from './mollieConnect.service.js';

/**
 * Investigated per this task's own brief (§1): no "assignee" concept
 * exists anywhere in this admin codebase (no admin-to-application
 * assignment table/column), and the root contract's own written rules
 * (§11 "Compact Admin architecture") never mention one — the board's
 * filter row naming it is aspirational visual content beyond what the
 * spec text actually requires. Not built here; if a real assignee system
 * is added later, this queue is the natural place to surface it.
 */

/**
 * @param {object} opts
 * @param {string} [opts.onboardingStatus] - filters on the partner's CURRENT
 *   onboarding_status (not the review row's own `status` — the review row
 *   only ever reflects the OUTCOME of the revision it belongs to, e.g.
 *   'approved', while the partner's own onboarding_status is the real
 *   current-state signal an admin triaging this queue actually needs —
 *   e.g. an 'approved' review's partner could now be 'approved_awaiting_
 *   payment', 'paid_awaiting_activation', or already 'live').
 * @param {'oldest'|'newest'} [opts.sort] - by the latest review's submitted_at.
 *   Default 'oldest' — the longest-waiting applications surface first,
 *   matching a triage queue's own natural priority (real "age" signal per
 *   the board's own filter row, implemented as an ordering rather than a
 *   literal date-range filter — simpler, and every row already carries its
 *   own submitted_at/age_days for an admin to judge directly).
 * @param {number} [opts.page]
 * @param {number} [opts.limit]
 * @param {string} [opts.search] - direct user request (a search bar for this
 *   queue) — matches the business name or the owner's email, case-
 *   insensitive substring, same in-memory-filter approach this whole
 *   function already uses (see its own header comment on why that's the
 *   deliberate design at this project's real scale, not a shortcut).
 * @returns {Promise<{ data: object[], total: number, page: number, limit: number }>}
 */
export async function listOnboardingReviewQueue({ onboardingStatus, sort = 'oldest', page = 1, limit = 20, search } = {}) {
  // Step 1 — every partner_onboarding_reviews row, newest revision first per
  // partner (matches the index migration 142 already created:
  // (partner_id, revision DESC)). Scoped to 'business_and_first_gift' only
  // — this task's queue explicitly excludes 'gift_only' (TASK 37's existing
  // queue stays separate; task 6 wires it into nav later, not this task).
  const { data: reviewRows, error: reviewErr } = await supabaseAdmin
    .from('partner_onboarding_reviews')
    .select('id, partner_id, revision, review_target, status, submitted_at, resolved_at, note')
    .eq('review_target', 'business_and_first_gift')
    .order('partner_id', { ascending: true })
    .order('revision', { ascending: false });
  if (reviewErr) throw reviewErr;

  // Step 2 — reduce to the latest (highest-revision) row per partner. Rows
  // arrive already ordered (partner_id, revision DESC), so the first time
  // a partner_id is seen IS its latest revision — no extra sort needed.
  const latestByPartner = new Map();
  for (const row of reviewRows ?? []) {
    if (!latestByPartner.has(row.partner_id)) latestByPartner.set(row.partner_id, row);
  }

  const partnerIds = [...latestByPartner.keys()];
  if (partnerIds.length === 0) {
    return { data: [], total: 0, page, limit };
  }

  // Step 3 — the partner rows themselves (name/current onboarding_status) —
  // only for partners that actually have a review row, i.e. genuinely went
  // through self-registration. An admin-created partner (onboarding_status
  // 'live' by default, migration 136, NEVER self-registered) has no review
  // row at all and is correctly absent from this entire queue.
  const { data: partnerRows, error: partnerErr } = await supabaseAdmin
    .from('partners')
    .select('id, name, email, onboarding_status')
    .in('id', partnerIds);
  if (partnerErr) throw partnerErr;
  const partnerById = new Map((partnerRows ?? []).map((p) => [p.id, p]));

  // Step 4 — merge, apply the real onboarding_status filter, compute the
  // cheap "next action" signal + age, sort, paginate. All in-memory —
  // acceptable at this project's real scale (see this file's own header
  // comment).
  const now = Date.now();
  let rows = partnerIds
    .map((partnerId) => {
      const partner = partnerById.get(partnerId);
      const review = latestByPartner.get(partnerId);
      if (!partner) return null; // defensive — a review row for a since-deleted partner
      const submittedAtMs = review.submitted_at ? new Date(review.submitted_at).getTime() : null;
      return {
        partner_id: partnerId,
        partner_name: partner.name,
        partner_email: partner.email,
        onboarding_status: partner.onboarding_status,
        review: {
          id: review.id,
          revision: review.revision,
          review_target: review.review_target,
          status: review.status,
          submitted_at: review.submitted_at,
          resolved_at: review.resolved_at,
        },
        // The board's own "actionable issue" filter, kept deliberately
        // simple per this task's own brief ("investigate what's realistic
        // to compute here versus over-building"): this row's CURRENT status
        // genuinely requires an admin action right now. `in_review` is one
        // such status (nothing else in the app can move it forward except
        // an admin decision) — every other status waits on the business
        // (draft/changes_required/approved_awaiting_payment) or is terminal
        // (rejected/live).
        //
        // Direct user bug fix (2026-09-15): `paid_awaiting_activation` was
        // wrongly grouped with the "waits on the business" statuses above —
        // TASK 5 added a real admin action for exactly this status (Confirm
        // Go Live, admin/src/app/admin/onboarding/[partnerId]/page.jsx:250),
        // so it's the business waiting on the ADMIN here, not the other way
        // around. Left out, these rows never sorted to the top of the queue
        // (see the `actionable`-first sort just below) even though they
        // genuinely needed attention.
        actionable: partner.onboarding_status === 'in_review' || partner.onboarding_status === 'paid_awaiting_activation',
        age_days: submittedAtMs != null ? Math.floor((now - submittedAtMs) / 86400000) : null,
      };
    })
    .filter(Boolean);

  if (onboardingStatus) {
    rows = rows.filter((r) => r.onboarding_status === onboardingStatus);
  }

  if (search) {
    const needle = search.trim().toLowerCase();
    if (needle) {
      rows = rows.filter((r) =>
        r.partner_name?.toLowerCase().includes(needle) || r.partner_email?.toLowerCase().includes(needle)
      );
    }
  }

  rows.sort((a, b) => {
    // Direct user request (2026-09-15): rows genuinely needing an admin
    // action now (`actionable`) sort ahead of everything waiting on the
    // business/terminal — an admin opening this queue shouldn't have to
    // hunt through "waiting on the business" rows to find the ones only
    // they can move forward. The existing oldest/newest submitted_at order
    // (and its own deterministic partner_id tiebreak) still applies WITHIN
    // each of the two groups, unchanged.
    if (a.actionable !== b.actionable) return a.actionable ? -1 : 1;
    const aTime = a.review.submitted_at ? new Date(a.review.submitted_at).getTime() : 0;
    const bTime = b.review.submitted_at ? new Date(b.review.submitted_at).getTime() : 0;
    // Deterministic tiebreak on partner_id so pagination doesn't reshuffle
    // rows with an identical submitted_at between requests (per the board's
    // own "stable server counts and deterministic ordering" rule).
    if (aTime !== bTime) return sort === 'newest' ? bTime - aTime : aTime - bTime;
    return a.partner_id < b.partner_id ? -1 : a.partner_id > b.partner_id ? 1 : 0;
  });

  const total = rows.length;
  const offset = (page - 1) * limit;
  const paged = rows.slice(offset, offset + limit);

  return { data: paged, total, page, limit };
}

// ─── TASK 4 — Review Detail ─────────────────────────────────────────────

// Pre-launch QA fix (point 11) — `active` added so Guard 8
// (businessAndGiftNotBlocked, admin.partners.service.js:confirmGoLive) has
// a real, non-fabricated checklist preview instead of an always-pass stub.
const ONBOARDING_PARTNER_FIELDS = `
  id, name, email, onboarding_status, phone_verified, in_person_verified,
  verification_note, changes_requested_note, submitted_at, reviewed_by,
  reviewed_at, onboarding_gift_id, active
`;

// The exact fields validateLocationForOnboarding() checks (business.
// onboarding.service.js) plus the display-only fields the board's own
// "Zaakdetails" screen (page 2/6) also shows (contact/website).
//
// Real bug found and fixed (direct user report, "why is main_category_id
// flagged as changed when I never touched it"): this used to omit
// `main_category_id`, on the assumption a self-registered business never
// gets one set — WRONG, confirmed live: `business.lg.service.js:
// resolveCategoryFields` auto-syncs it onto the location the first time
// the business's Gift category resolves to a matching `main_categories`
// row (a real, working mechanism, just not one this file's own comment
// knew about). Since `MATERIAL_LOCATION_FIELDS` (business.onboarding.
// service.js) DOES include `main_category_id` in the snapshot-mismatch
// check below, omitting it here made `current.main_category_id` always
// read as `undefined` → compared as `null` against the snapshot's real,
// unchanged value → a GUARANTEED false "changed since submission" flag
// for every such business, visible on both this review-detail page and
// (via the identical `snapshotFieldsMatch` call) the real Confirm Go Live
// guard 2 — blocking a business from ever going live even though nothing
// had actually changed.
const ONBOARDING_LOCATION_FIELDS = `
  id, name, kvk_number, category, main_category_id, description_nl, description_en,
  address, contact, website, coordinates, city_id, active, card_slogan_nl, card_slogan_en
`;

const ONBOARDING_GIFT_FIELDS = `
  id, type, title_nl, title_en, description_nl, description_en, category,
  price_cents, value_cents, reference_value_cents, reference_value_verified_at, offer_conditions_nl, offer_conditions_en,
  validity_days, end_date, status, image_url
`;

// Track 03+04, TASK 7 — "audit UI" investigation finding: TASK 1 wired real
// `audit_events` rows for every onboarding transition, and TASK 6 closed
// the Gift-review gap, but NOTHING in this admin UI ever showed them —
// Review Detail (this file, task 4) only ever surfaced
// `partner_onboarding_reviews`' own resolved/note fields, a narrower,
// non-audit-specific view (no actor identity, no before/after metadata).
// Same shape gap Give Admin's own track 02 TASK 6 found and fixed. Fixed
// here the same way: included inline in this existing detail payload (no
// new endpoint), reusing `GiveAuditDetailSheet.jsx`'s existing frontend
// pattern (per this task's own instruction) rather than building a second
// one — that component only needs `source`/`action`/`entity_type`/
// `entity_id`/`entity_label`/`actor_id`/`actor_email`/`created_at`/`reason`/
// `metadata`, all of which are shaped below.
const ONBOARDING_AUDIT_ACTIONS = [
  AUDIT_ACTION.ONBOARDING_SUBMITTED,
  AUDIT_ACTION.ONBOARDING_APPROVED,
  AUDIT_ACTION.ONBOARDING_CHANGES_REQUESTED,
  AUDIT_ACTION.ONBOARDING_REJECTED,
  AUDIT_ACTION.ONBOARDING_ACTIVATED,
  AUDIT_ACTION.CAPABILITY_CHANGED,
];

const AUDIT_ACTION_LABEL = {
  [AUDIT_ACTION.ONBOARDING_SUBMITTED]: 'Submitted for review',
  [AUDIT_ACTION.ONBOARDING_APPROVED]: 'Approved',
  [AUDIT_ACTION.ONBOARDING_CHANGES_REQUESTED]: 'Changes requested',
  [AUDIT_ACTION.ONBOARDING_REJECTED]: 'Rejected',
  [AUDIT_ACTION.ONBOARDING_ACTIVATED]: 'Confirmed go-live',
  [AUDIT_ACTION.CAPABILITY_CHANGED]: 'Capability changed',
};

/**
 * Resolves each raw `audit_events` row into the shape
 * `GiveAuditDetailSheet.jsx` already expects — actor email (admin_users
 * lookup, same pattern `adminGive.overview.service.js:resolveActivityLabels`
 * already established) and a human `entity_label` (a revision number when
 * the metadata carries one, else the action's own friendly name — there's
 * no single natural "title" to look up here the way Give Admin's gifts/
 * locations/taxonomy items have one).
 */
async function resolveOnboardingAuditLabels(events) {
  const actorIds = [...new Set(events.map((e) => e.actor_id).filter(Boolean))];
  const { data: actors } = actorIds.length
    ? await supabaseAdmin.from('admin_users').select('id, email').in('id', actorIds)
    : { data: [] };
  const actorEmail = new Map((actors ?? []).map((a) => [a.id, a.email]));

  return events.map((e) => ({
    source: 'business', // onboarding audit rows always live in `audit_events` — GiveAuditDetailSheet's `source === 'platform'` branch never applies here
    action: e.action,
    entity_type: e.entity_type,
    entity_id: e.entity_id,
    entity_label: e.metadata?.reviewRevision ? `Revision ${e.metadata.reviewRevision}` : (AUDIT_ACTION_LABEL[e.action] ?? e.action),
    entity_label_nl: null, // no NL/EN split for this label — it's a revision number or an admin-facing action name, not customer-facing content
    actor_id: e.actor_id,
    actor_email: actorEmail.get(e.actor_id) ?? null,
    reason: e.reason ?? null,
    metadata: e.metadata,
    created_at: e.created_at,
  }));
}

/**
 * GET /api/admin/onboarding/reviews/:partnerId — the real Review Detail
 * payload (task 4). Deliberately a LEAN, purpose-built fetch rather than
 * calling `admin.partners.service.js:getAdminPartnerById` and extending its
 * result — investigated per this task's own brief: that function also
 * aggregates reward/referral history and linked-locations data this page
 * never displays (PartnerDetailModal's own concern, not Review Detail's),
 * so reusing it would mean paying for queries this page throws away. The
 * PARTNER_FIELDS-shaped column list is duplicated in spirit, not by
 * import, because that function's own field list is a private module
 * constant there — kept in sync by hand, same as this project's existing
 * convention for the handful of other cases where two files need
 * overlapping-but-not-identical column lists (e.g. GIFT_FIELDS in
 * business.lg.service.js vs. the leaner list adminGive.gift.service.js
 * selects for its own different purpose).
 *
 * @param {string} partnerId
 * @returns {Promise<object|null>} null if the partner doesn't exist
 */
export async function getOnboardingReviewDetail(partnerId) {
  const { data: partner, error: partnerErr } = await supabaseAdmin
    .from('partners')
    .select(ONBOARDING_PARTNER_FIELDS)
    .eq('id', partnerId)
    .maybeSingle();
  if (partnerErr) throw partnerErr;
  if (!partner) return null;

  const [{ data: reviews, error: reviewsErr }, { data: location, error: locErr }, giftResult, { data: subscription, error: subErr }, { data: auditRows, error: auditErr }, payoutDetails] = await Promise.all([
    supabaseAdmin
      .from('partner_onboarding_reviews')
      .select('*')
      .eq('partner_id', partnerId)
      .eq('review_target', 'business_and_first_gift')
      .order('revision', { ascending: false }),
    supabaseAdmin
      .from('locations')
      .select(ONBOARDING_LOCATION_FIELDS)
      .eq('partner_id', partnerId)
      .maybeSingle(),
    partner.onboarding_gift_id
      ? supabaseAdmin.from('gifts').select(ONBOARDING_GIFT_FIELDS).eq('id', partner.onboarding_gift_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    // Track 04, TASK 5 — the payment summary (board screen 07's "Betaald
    // via Mollie" row) + a cheaply-derivable preview of guard 6
    // (paymentServerVerifiedAndReconciled, admin.partners.service.js:
    // confirmGoLive). Since this is already being fetched for display,
    // there's no separate "dry-run confirmGoLive" endpoint needed for that
    // one guard either — investigated per this task's own brief.
    supabaseAdmin.from('lg_subscriptions').select('*').eq('partner_id', partnerId).maybeSingle(),
    // Track 03+04, TASK 7 — the audit-UI fix, see this file's own doc
    // comment on ONBOARDING_AUDIT_ACTIONS above.
    supabaseAdmin
      .from('audit_events')
      .select('*')
      .eq('partner_id', partnerId)
      .in('action', ONBOARDING_AUDIT_ACTIONS)
      .order('created_at', { ascending: false })
      .limit(20),
    // Pre-launch QA fix (point 11) — Guard 7's payout half
    // (admin.partners.service.js:confirmGoLive) reads this same real
    // `partner_payout_details` row; surfaced here so the checklist preview
    // isn't guessing at it either.
    getPayoutDetails(partnerId),
  ]);
  if (reviewsErr) throw reviewsErr;
  if (locErr) throw locErr;
  if (giftResult.error) throw giftResult.error;
  if (subErr) throw subErr;
  if (auditErr) throw auditErr;
  const gift = giftResult.data;
  if (gift) {
    // "Toon waarde op de cadeaubon" (migration 242): its own read, so this page works before the column exists (then: off)
    const { data: flag, error: flagErr } = await supabaseAdmin.from('gifts').select('show_value_on_voucher').eq('id', gift.id).maybeSingle();
    gift.show_value_on_voucher = !flagErr && flag?.show_value_on_voucher === true;
  }
  const auditHistory = await resolveOnboardingAuditLabels(auditRows ?? []);

  // The paid invoice this activation is based on — real reference/amount/
  // date for the UI's payment summary row (board screen 07). Not the full
  // invoice history (that's `/business/more/billing`'s own concern) — just
  // the most recent paid one, which is what "Betaald via Mollie" is
  // showing an admin in the mock.
  let latestPaidInvoice = null;
  if (subscription) {
    const { data: invoice, error: invoiceErr } = await supabaseAdmin
      .from('lg_billing_invoices')
      .select('amount_cents, currency, status, mollie_payment_id, paid_at')
      .eq('subscription_id', subscription.id)
      .eq('status', 'paid')
      .order('paid_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (invoiceErr) throw invoiceErr;
    latestPaidInvoice = invoice;
  }

  const latestReview = reviews?.[0] ?? null;

  // "Submitted vs. now" — a real, useful signal even before an admin ever
  // reaches Confirm Go Live (task 5's own guard 2 checks this same thing
  // at activation time; showing it here lets an admin catch drift on a
  // fresh `in_review` application, which isn't material-field-locked yet —
  // see this function's own doc comment on why that's a real, possible case).
  let changedSinceSubmission = null;
  if (latestReview?.snapshot) {
    const locationMismatches = location ? snapshotFieldsMatch(latestReview.snapshot.location, location, REVIEW_LOCATION_FIELDS) : [];
    const giftMismatches = gift ? snapshotFieldsMatch(latestReview.snapshot.gift, gift, REVIEW_GIFT_FIELDS) : [];
    changedSinceSubmission = {
      location: locationMismatches,
      gift: giftMismatches,
      hasChanges: locationMismatches.length > 0 || giftMismatches.length > 0,
      diffs: [
        ...(location ? snapshotFieldDiffs(latestReview.snapshot.location, location, REVIEW_LOCATION_FIELDS).map((d) => ({ ...d, entity: 'location' })) : []),
        ...(gift ? snapshotFieldDiffs(latestReview.snapshot.gift, gift, REVIEW_GIFT_FIELDS).map((d) => ({ ...d, entity: 'gift' })) : []),
      ],
    };
  }

  return {
    partner,
    location,
    gift,
    reviews: reviews ?? [],
    latest_review: latestReview,
    changed_since_submission: changedSinceSubmission,
    subscription,
    latest_paid_invoice: latestPaidInvoice,
    audit_history: auditHistory,
    payout_details: payoutDetails,
    // Mollie Connect (8 Dec 2026): after the switch-over this replaces payout_details in the Confirm Go Live checklist.
    mollie: await getMollieStatus(partnerId).catch(() => null),
  };
}
