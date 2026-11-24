/**
 * services/admin.member-relationships.service.js
 *
 * Data layer for the admin Member x Location Rank + Engagement endpoints
 * (Module D — see services/engagement.service.js for the naming-collision
 * note vs. matching.service.js's content-ranking "rank").
 *
 * customer_id has no FK (matches carts/orders/claims convention), so
 * PostgREST can't embed profiles(...) directly — member name/email is
 * enriched via a second query, same pattern claims services use for
 * deal/pass details. location_id does have an FK, so location name embeds
 * directly.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { setRelationshipRankManually } from './engagement.service.js';

const RELATIONSHIP_FIELDS =
  'id, customer_id, location_id, rank, rank_updated_at, engagement, engagement_updated_at, first_valid_activity_at, last_valid_activity_at, valid_activity_count, created_at, updated_at, location:locations(id, name)';

async function attachMembers(relationships) {
  const customerIds = [...new Set(relationships.map((r) => r.customer_id).filter(Boolean))];
  if (!customerIds.length) return relationships;

  const { data: profiles, error } = await supabaseAdmin
    .from('profiles')
    .select('id, name, email')
    .in('id', customerIds);
  if (error) throw error;

  const profileById = new Map((profiles ?? []).map((p) => [p.id, p]));
  return relationships.map((r) => ({ ...r, member: profileById.get(r.customer_id) ?? null }));
}

/**
 * GET /api/admin/member-relationships
 *
 * @param {object} opts
 * @param {string} [opts.location_id]
 * @param {string} [opts.rank]
 * @param {string} [opts.engagement]
 * @param {string} [opts.search]  - member name/email/id
 * @param {number} [opts.page=1]
 * @param {number} [opts.limit=20]
 */
export async function getAdminMemberRelationships({ location_id, rank, engagement, search, page = 1, limit = 20 }) {
  const offset = (page - 1) * limit;

  let query = supabaseAdmin
    .from('member_location_relationships')
    .select(RELATIONSHIP_FIELDS, { count: 'exact' })
    .order('updated_at', { ascending: false });

  if (location_id) query = query.eq('location_id', location_id);
  if (rank) query = query.eq('rank', rank);
  if (engagement) query = query.eq('engagement', engagement);

  // The member search filter needs the profiles enrichment applied first
  // (customer_id has no FK for an .or(...) ilike at the DB layer), so —
  // same convention as admin.customers.service.js's min_referrals filter —
  // pagination is deferred to after that JS-side filter when search is set.
  if (!search) {
    query = query.range(offset, offset + limit - 1);
  }

  const { data: rows, error, count } = await query;
  if (error) throw error;

  const enriched = await attachMembers(rows ?? []);

  if (!search) {
    return { data: enriched, total: count ?? enriched.length, page, limit };
  }

  const needle = search.toLowerCase();
  const filtered = enriched.filter((r) =>
    r.member?.name?.toLowerCase().includes(needle) ||
    r.member?.email?.toLowerCase().includes(needle) ||
    r.customer_id === search
  );
  const paginated = filtered.slice(offset, offset + limit);

  return { data: paginated, total: filtered.length, page, limit };
}

/**
 * GET /api/admin/member-relationships/:id
 * Full relationship row + activity event history + rank-change history.
 */
export async function getAdminMemberRelationshipById(id) {
  const { data: relationship, error } = await supabaseAdmin
    .from('member_location_relationships')
    .select(`${RELATIONSHIP_FIELDS}`)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!relationship) return null;

  const [{ data: profile }, { data: events, error: eventsError }, { data: rankHistory, error: historyError }] = await Promise.all([
    supabaseAdmin.from('profiles').select('id, name, email').eq('id', relationship.customer_id).maybeSingle(),
    supabaseAdmin
      .from('member_location_activity_events')
      .select('id, source, source_ref_id, occurred_at, created_at')
      .eq('customer_id', relationship.customer_id)
      .eq('location_id', relationship.location_id)
      .order('occurred_at', { ascending: false }),
    supabaseAdmin
      .from('member_location_rank_history')
      .select('id, previous_rank, new_rank, changed_by, admin_id, admin_email, reason, created_at')
      .eq('relationship_id', id)
      .order('created_at', { ascending: false }),
  ]);
  if (eventsError) throw eventsError;
  if (historyError) throw historyError;

  return {
    ...relationship,
    member: profile ?? null,
    activity_events: events ?? [],
    rank_history: rankHistory ?? [],
  };
}

/**
 * PATCH /api/admin/member-relationships/:id/rank — manual correction.
 * reason required; both directions allowed (unlike system promotions,
 * which only ever move forward). Delegates the write + history-log to
 * engagement.service.js so the audit trail is written from one place
 * regardless of caller (system vs. admin).
 */
export async function updateAdminMemberRelationshipRank(id, { rank, reason, adminId, adminEmail }) {
  return setRelationshipRankManually(id, { rank, reason, adminId, adminEmail });
}
