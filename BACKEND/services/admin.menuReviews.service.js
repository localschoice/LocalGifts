/**
 * services/admin.menuReviews.service.js
 *
 * A4 Admin Menu Review. Completely separate from the business + first-Gift review (admin.onboardingReviews.service.js): nothing here reads
 * or writes onboarding status, and approving a menu can never activate a business. The decision itself is one transaction in Postgres
 * (lg_menu_review_decide, migration 203), bound to the frozen revision's content hash.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { isLocationLive, LOCATION_LIVE_FIELDS } from '../lib/businessLive.js';
import { MENU_STATUS, menuCounts } from '../lib/structuredMenu.js';
import { REVISION_FIELDS } from './lg.menu.service.js';
import { logAuditEvent } from './audit.service.js';
import { AUDIT_ACTION, ENTITY_TYPE, ACTOR_TYPE } from '../constants/auditEvents.js';

// locations and lg_menu_revisions reference each other (location_id, last_published_menu_revision_id), so an embed must name the foreign key.
const REVIEWABLE = [MENU_STATUS.IN_REVIEW, MENU_STATUS.CHANGES_REQUIRED, MENU_STATUS.APPROVED, MENU_STATUS.PUBLISHED];
const LOCATION_FIELDS = `${LOCATION_LIVE_FIELDS}, name, category, last_published_menu_revision_id, city:cities(name)`;

function fail(code, message, status) {
  const e = new Error(message);
  e.code = code;
  e.status = status;
  return e;
}

const summarizeLocation = (location) => ({
  id: location?.id ?? null,
  name: location?.name ?? null,
  category: location?.category ?? null,
  city: location?.city?.name ?? null,
  partner_id: location?.partner_id ?? null,
  business_live: isLocationLive(location),
  onboarding_status: location?.partner?.onboarding_status ?? null,
});

export async function listMenuReviews({ status, page = 1, limit = 20 }) {
  const from = (page - 1) * limit;
  let query = supabaseAdmin
    .from('lg_menu_revisions')
    .select(`id, location_id, revision_number, status, content, submitted_at, reviewed_at, decision, location:locations!lg_menu_revisions_location_id_fkey(${LOCATION_FIELDS})`, { count: 'exact' })
    .eq('source', 'merchant')
    .in('status', status && REVIEWABLE.includes(status) ? [status] : REVIEWABLE)
    .order('submitted_at', { ascending: false, nullsFirst: false })
    .range(from, from + limit - 1);
  const { data, error, count } = await query;
  if (error) throw error;
  return {
    total: count ?? 0,
    data: (data ?? []).map(({ content, location, ...row }) => ({ ...row, counts: menuCounts(content), location: summarizeLocation(location) })),
  };
}

export async function getMenuReview(revisionId) {
  const { data: revision, error } = await supabaseAdmin.from('lg_menu_revisions').select(REVISION_FIELDS).eq('id', revisionId).maybeSingle();
  if (error) throw error;
  if (!revision) return null;

  const { data: location, error: locationError } = await supabaseAdmin.from('locations').select(LOCATION_FIELDS).eq('id', revision.location_id).maybeSingle();
  if (locationError) throw locationError;

  const [{ data: published, error: publishedError }, { data: events, error: eventsError }, { count: photoCount, error: photoError }] = await Promise.all([
    location?.last_published_menu_revision_id && location.last_published_menu_revision_id !== revision.id
      ? supabaseAdmin.from('lg_menu_revisions').select('id, revision_number, status, content, published_at, source').eq('id', location.last_published_menu_revision_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabaseAdmin.from('lg_menu_revision_events').select('id, action, from_status, to_status, actor_type, actor_id, note, created_at').eq('revision_id', revisionId).order('created_at', { ascending: true }),
    supabaseAdmin.from('location_menu_photos').select('id', { count: 'exact', head: true }).eq('location_id', revision.location_id),
  ]);
  if (publishedError) throw publishedError;
  if (eventsError) throw eventsError;
  if (photoError) throw photoError;

  return {
    revision: { ...revision, counts: menuCounts(revision.content) },
    location: summarizeLocation(location),
    published: published ? { ...published, counts: menuCounts(published.content) } : null,
    photo_count: photoCount ?? 0,
    events: events ?? [],
  };
}

const DECIDE_ERRORS = {
  revision_not_found: ['Menu revision not found', 404],
  revision_not_in_review: ['This revision is no longer in review.', 409],
  revision_hash_mismatch: ['This is not the revision that was submitted for review. Reload the page.', 409],
  feedback_required: ['Feedback is required when requesting changes.', 400],
  invalid_decision: ['Invalid decision.', 400],
};

export async function decideMenuReview(revisionId, adminId, { decision, feedback, expectedHash }) {
  const { data, error } = await supabaseAdmin.rpc('lg_menu_review_decide', {
    p_revision_id: revisionId,
    p_admin_id: adminId,
    p_decision: decision,
    p_feedback: feedback ?? null,
    p_expected_hash: expectedHash ?? null,
  });
  if (error) {
    const known = DECIDE_ERRORS[error.message];
    if (known) throw fail(error.message, known[0], known[1]);
    throw error;
  }

  const { data: row } = await supabaseAdmin
    .from('lg_menu_revisions')
    .select('location_id, revision_number, location:locations!lg_menu_revisions_location_id_fkey(partner_id)')
    .eq('id', revisionId)
    .maybeSingle();
  // audit_events needs a partner; a partner-less location is covered by lg_menu_revision_events, written inside the transaction.
  if (row?.location?.partner_id) {
    await logAuditEvent({
      partnerId: row.location.partner_id,
      entityType: ENTITY_TYPE.MENU_REVISION,
      entityId: revisionId,
      action: decision === 'APPROVED' ? AUDIT_ACTION.MENU_REVISION_APPROVED : AUDIT_ACTION.MENU_REVISION_CHANGES_REQUESTED,
      actorId: adminId,
      actorType: ACTOR_TYPE.ADMIN,
      reason: feedback ?? undefined,
      metadata: { location_id: row.location_id, revision_number: row.revision_number, outcome_status: data.status, business_live: data.business_live },
    });
  }
  // Hook for A2 (emails on hold): the business gets no email for a decision. It sees the outcome and feedback on /business/menu/structured.
  return data;
}
