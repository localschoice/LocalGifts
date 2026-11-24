/**
 * services/adminGive.overview.service.js
 *
 * Give Admin (track 02) — TASK 4: Give Overview (spec §3). The one hard
 * rule (spec's own words): "Counts use one server snapshot/time basis so
 * cards and rows cannot visibly disagree." Enforced structurally here, not
 * just by convention — every count and every issue row below is derived
 * from the SAME two reads (`fetchGiveCandidateGifts()` + one `locations`
 * query), computed once per request, never five separate COUNT queries
 * that could each observe a different moment in time.
 *
 * Reuses the exact production engine (`fetchGiveCandidateGifts`/
 * `eligibilityReasons`, already relied on by TASK 2/3) and TASK 2's own
 * `hasFiniteCoordinates`-based geocoding-status rule — never a second
 * hand-rolled eligibility pass.
 *
 * `route: 'category'`, no `lat`/`lng`/`radius_km` — verified live (not
 * just reasoned about on paper, per this task's own instruction) against
 * all 170 real candidate gifts in this database: `OUTSIDE_RADIUS` fires
 * zero times under these query conditions (`distance_km` resolves to
 * `Infinity` with no reference point; `Infinity > undefined` is `false` in
 * JS regardless), and `WRONG_BUSINESS` structurally can't fire on any
 * non-`'place'` route at all (eligibilityReasons() only checks it inside
 * the `route === PLACE` branch). That leaves exactly the 8 universal
 * hard-eligibility checks spec §4 rules 1-8 describe — nothing
 * route/location-conditional leaking in.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { fetchGiveCandidateGifts, eligibilityReasons, hasFiniteCoordinates } from './lg.give.service.js';
import { GIVE_ROUTE, GIVE_BUDGET } from '../constants/give.js';
import { AUDIT_ACTION } from '../constants/auditEvents.js';

// The Give-specific actions TASK 2/3 actually added to the (shared,
// business-scoped) `audit_events` table. Deliberately NOT including
// GIFT_PUBLISHED/GIFT_PAUSED here even though `setGiftStatus()` logs
// those too — those are general Localgifts catalog actions that predate
// this track entirely (any merchant publishing a gift produces one,
// nothing to do with Give matching) — including them would make "Recent
// activity" mostly just the ordinary Business OS gift-management firehose,
// not Give-relevant activity specifically. Scoped exactly to what this
// task's own brief asks: "Give-related AUDIT_ACTION values from TASK 2/3."
const GIVE_RELEVANT_AUDIT_ACTIONS = [
  AUDIT_ACTION.LOCATION_COORDINATES_CORRECTED,
  AUDIT_ACTION.GIFT_BASE_FIELDS_UPDATED,
  AUDIT_ACTION.GIVE_CATEGORY_ASSIGNED,
  AUDIT_ACTION.GIVE_PREFERENCES_UPDATED,
  AUDIT_ACTION.GIVE_OCCASIONS_UPDATED,
];

// Which of eligibilityReasons()'s codes count as a "data issue" (spec's
// own bucket, distinct from "location issues") — exactly the 4 this
// task's brief names. INVALID_LOCATION is deliberately excluded: a gift's
// invalid-location reason is inherited entirely from its business's own
// coordinates, already counted once via `location_issues` — double-
// counting it as a second, gift-level "data issue" would misrepresent one
// real problem as two.
const DATA_ISSUE_REASONS = ['INVALID_PRICE', 'OUTSIDE_VALIDITY', 'MATCHING_INCOMPLETE', 'INACTIVE_CATEGORY'];

const REASON_LABEL = {
  BUSINESS_NOT_LIVE: 'gift(s) at a business that is not LIVE',
  GIFT_NOT_LIVE: 'gift(s) not published',
  OUTSIDE_VALIDITY: 'gift(s) outside their validity period',
  NOT_SELLABLE: 'gift(s) not sellable (paused or sold out)',
  INVALID_PRICE: 'gift(s) without a valid price',
  MATCHING_INCOMPLETE: 'gift(s) without a category',
  INACTIVE_CATEGORY: "gift(s) with an inactive category",
  LOCATION_NEEDS_REVIEW: 'business(es) with a location needing review',
  BUSINESS_NO_GIFTS: 'business(es) with no Give-mapped Gifts',
};

export async function getOverview() {
  // ── The one snapshot: two reads, computed once ──────────────────────
  const [candidates, locationsRes] = await Promise.all([
    fetchGiveCandidateGifts({ lat: undefined, lng: undefined }),
    supabaseAdmin.from('locations').select('id, name, active, coordinates, partner_id'),
  ]);
  if (locationsRes.error) throw locationsRes.error;
  const locations = locationsRes.data ?? [];
  const snapshotAt = new Date().toISOString();

  const query = {
    route: GIVE_ROUTE.CATEGORY, // non-'place' — see this file's own header for the verified OUTSIDE_RADIUS/WRONG_BUSINESS reasoning
    budget: GIVE_BUDGET.ANY,
    selected_place_id: null,
    radius_km: undefined,
    category: null,
    preferences: new Set(),
    occasion: null,
  };
  const gifts = candidates.map((c) => ({ ...c, reasons: eligibilityReasons(c, query) }));

  // ── Summary cards ────────────────────────────────────────────────────
  const liveBusinesses = locations.filter((l) => l.active).length;
  const liveGifts = gifts.filter((g) => g.gift_live).length;
  const completeMatching = gifts.filter((g) => g.matching_complete).length;
  const unavailableNow = gifts.filter((g) => g.gift_live && g.reasons.length > 0).length;

  const locationsNeedingReview = locations.filter((l) => l.active && !hasFiniteCoordinates(l.coordinates));
  const locationIssues = locationsNeedingReview.length;

  const dataIssueGifts = gifts.filter((g) => g.reasons.some((r) => DATA_ISSUE_REASONS.includes(r)));
  const dataIssues = dataIssueGifts.length;

  // ── Top actionable issues — grouped by reason code + count, per this
  // task's own instruction ("not one row per gift") — each carries a real
  // deep-link (spec's own table: business-level issues → Business Detail,
  // gift-level → Gift Detail). No filtered LIST view exists yet for any
  // of these categories (that's future work beyond this track's current
  // scope) — a multi-item row's `sample_id` links to the FIRST affected
  // item as the real, honest best-available deep-link target; the count
  // itself is always the true full count, not just the sample's.
  const businessesWithNoGifts = locations.filter((l) => l.active && !candidates.some((c) => c.business_id === l.id));

  const issueBuckets = [
    { reason: 'BUSINESS_NO_GIFTS', items: businessesWithNoGifts.map((l) => ({ id: l.id, target: 'business' })) },
    { reason: 'LOCATION_NEEDS_REVIEW', items: locationsNeedingReview.map((l) => ({ id: l.id, target: 'business' })) },
    ...Object.keys(REASON_LABEL)
      .filter((r) => !['LOCATION_NEEDS_REVIEW', 'BUSINESS_NO_GIFTS'].includes(r))
      .map((reason) => ({
        reason,
        items: gifts.filter((g) => g.reasons.includes(reason)).map((g) => ({ id: g.gift_id, target: 'gift' })),
      })),
  ];

  // NOT capped to 5 here — real finding while writing this task's own
  // verification: the current real dataset has an overwhelming
  // MATCHING_INCOMPLETE/INACTIVE_CATEGORY count (169 each — Give Admin's
  // taxonomy assignment is brand new, almost nothing has been mapped yet),
  // which would silently push any lower-volume real issue (a single
  // expired gift, say) off a hard 5-item API response entirely — making
  // the API itself untestable/unusable for anything but the two dominant
  // buckets. There are at most ~9 distinct reason codes total (bounded by
  // this file's own REASON_LABEL keys), so returning all non-zero buckets
  // is never actually a large payload. The mock's own "~3-5 rows" is a
  // DISPLAY convention — the frontend slices to 5 (with a "view all"
  // affordance), the API stays complete and honestly represents reality.
  const topIssues = issueBuckets
    .filter((b) => b.items.length > 0)
    .map((b) => ({
      reason: b.reason,
      label: REASON_LABEL[b.reason],
      count: b.items.length,
      deep_link: { target: b.items[0].target, id: b.items[0].id },
    }))
    .sort((a, b) => b.count - a.count);

  // ── Recent activity — merged from BOTH audit tables, sorted together ──
  const [giveActionsRes, taxonomyEventsRes] = await Promise.all([
    supabaseAdmin.from('audit_events').select('*').in('action', GIVE_RELEVANT_AUDIT_ACTIONS).order('created_at', { ascending: false }).limit(10),
    supabaseAdmin.from('give_admin_audit_events').select('*').order('created_at', { ascending: false }).limit(10),
  ]);
  if (giveActionsRes.error) throw giveActionsRes.error;
  if (taxonomyEventsRes.error) throw taxonomyEventsRes.error;

  const recentActivity = await resolveActivityLabels([
    ...(giveActionsRes.data ?? []).map((e) => ({ source: 'business', ...e })),
    ...(taxonomyEventsRes.data ?? []).map((e) => ({ source: 'platform', ...e })),
  ]);
  recentActivity.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  return {
    snapshot_at: snapshotAt,
    counts: {
      live_businesses: liveBusinesses,
      live_gifts: liveGifts,
      complete_matching: completeMatching,
      unavailable_now: unavailableNow,
      location_issues: locationIssues,
      data_issues: dataIssues,
    },
    top_issues: topIssues,
    recent_activity: recentActivity.slice(0, 10),
  };
}

/** Resolves a human-readable label for each merged activity row — gift title, location name, or taxonomy label. */
async function resolveActivityLabels(events) {
  const giftIds = events.filter((e) => e.entity_type === 'gift').map((e) => e.entity_id);
  const locationIds = events.filter((e) => e.entity_type === 'location').map((e) => e.entity_id);
  const taxonomyIds = events.filter((e) => e.entity_type === 'give_taxonomy_item').map((e) => e.entity_id);

  const actorIds = [...new Set(events.map((e) => e.actor_id).filter(Boolean))];

  const [giftsRes, locationsRes, taxonomyRes, actorsRes] = await Promise.all([
    giftIds.length ? supabaseAdmin.from('gifts').select('id, title_en, title_nl').in('id', giftIds) : { data: [] },
    locationIds.length ? supabaseAdmin.from('locations').select('id, name').in('id', locationIds) : { data: [] },
    taxonomyIds.length ? supabaseAdmin.from('give_taxonomy_items').select('id, label_en, label_nl').in('id', taxonomyIds) : { data: [] },
    actorIds.length ? supabaseAdmin.from('admin_users').select('id, email').in('id', actorIds) : { data: [] },
  ]);

  const giftTitle = new Map((giftsRes.data ?? []).map((g) => [g.id, g.title_en || g.title_nl]));
  // TASK 6 NL/EN audit fix — the SUMMARY label above stays single-locale by
  // design (spec §3's own "compact operational snapshot" framing), but the
  // OTHER locale's real value needs to stay available somewhere, not
  // silently dropped entirely — the frontend's audit detail sheet (this
  // task's own "from logged to visible" fix) is where it surfaces.
  const giftTitleNl = new Map((giftsRes.data ?? []).map((g) => [g.id, g.title_nl]));
  const locationName = new Map((locationsRes.data ?? []).map((l) => [l.id, l.name]));
  const taxonomyLabel = new Map((taxonomyRes.data ?? []).map((t) => [t.id, t.label_en]));
  const taxonomyLabelNl = new Map((taxonomyRes.data ?? []).map((t) => [t.id, t.label_nl]));
  const actorEmail = new Map((actorsRes.data ?? []).map((a) => [a.id, a.email]));

  return events.map((e) => {
    const entityLabel = e.entity_type === 'gift' ? giftTitle.get(e.entity_id)
      : e.entity_type === 'location' ? locationName.get(e.entity_id)
      : e.entity_type === 'give_taxonomy_item' ? taxonomyLabel.get(e.entity_id)
      : null;
    const entityLabelNl = e.entity_type === 'gift' ? giftTitleNl.get(e.entity_id)
      : e.entity_type === 'give_taxonomy_item' ? taxonomyLabelNl.get(e.entity_id)
      : null; // locations have no separate NL/EN split (a single `name` field)
    return {
      source: e.source,
      action: e.action,
      entity_type: e.entity_type,
      entity_label_nl: entityLabelNl ?? null,
      entity_id: e.entity_id,
      entity_label: entityLabel ?? null,
      actor_id: e.actor_id,
      // TASK 6 addition — spec §9: an audit record must expose "actor,
      // action, target, previous value, new value, timestamp and optional
      // reason/correlation ID." Before this, Overview's own feed only ever
      // showed the SUMMARY (source/action/label/timestamp) — the full
      // before/after was written to both tables correctly (TASK 1-3) but
      // never actually surfaced anywhere. Included inline here (not a new
      // endpoint — explicitly out of this task's own scope) so the
      // frontend's detail view needs no extra round-trip.
      actor_email: actorEmail.get(e.actor_id) ?? null,
      reason: e.reason ?? null,
      metadata: e.metadata ?? null,
      created_at: e.created_at,
    };
  });
}
