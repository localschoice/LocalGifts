/**
 * services/activity.service.js
 *
 * Data layer for the customer activity/notification feed.
 *
 * Exports:
 *   createActivity()          — insert one activity row (silent on error, never throws)
 *   activityExistsForMetadata() — dedup guard for cron-driven activities (e.g. expiry reminders)
 *   listCustomerActivities()  — paginated, newest-first, optionally filtered by category
 *   countUnreadActivities()   — unread badge count for a customer
 *   markActivityRead()        — mark a single activity read
 *   markAllActivitiesRead()   — mark every activity read (Activity page opened)
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { ACTIVITY_DEFINITIONS } from '../constants/activities.js';

/**
 * Creates an activity row for a customer-facing event.
 * Fire-and-forget by design — a failure here must never block the caller's
 * primary action (payment processing, claim resolution, etc.).
 *
 * @param {object} opts
 * @param {string} opts.customerId   - profiles.id. If falsy, this is a no-op
 *                                     (e.g. a guest pass not yet linked to an account).
 * @param {string} opts.type         - one of ACTIVITY_TYPE
 * @param {string} opts.title
 * @param {string} [opts.description]
 * @param {object} [opts.metadata]   - arbitrary reference data (pass_id, claim_id, ...)
 * @param {object} [opts.status]     - override the type's default {label, tone}
 * @param {string} [opts.notificationType] - matching-service notification kind (e.g. matching_benefit)
 * @param {string} [opts.locationId] - related locations.id, for matching notifications
 * @param {string} [opts.dealId]     - related deals.id, for matching notifications
 * @param {'in_app'|'email'} [opts.channel] - defaults to 'in_app'
 * @param {string} [opts.language]   - locale the notification was rendered in
 * @param {string} [opts.dedupKey]   - unique key preventing the same item being notified twice
 */
export async function createActivity({
  customerId, type, title, description, metadata, status,
  notificationType, locationId, dealId, channel, language, dedupKey,
}) {
  if (!customerId) return null;

  const definition = ACTIVITY_DEFINITIONS[type];
  if (!definition) {
    console.error('[activity] Unknown activity type:', type);
    return null;
  }

  const resolvedStatus = status ?? definition.status;
  const target = resolveTarget(definition, customerId, metadata);

  try {
    const { data, error } = await supabaseAdmin
      .from('activities')
      .insert({
        customer_id:  customerId,
        category:     definition.category,
        type,
        icon:         definition.icon,
        color:        definition.color,
        title,
        description:  description ?? null,
        status_label: resolvedStatus?.label ?? null,
        status_tone:  resolvedStatus?.tone ?? null,
        metadata:     metadata ?? {},
        target_type:  target.target_type,
        target_id:    target.target_id,
        notification_type: notificationType ?? null,
        location_id:  locationId ?? null,
        deal_id:      dealId ?? null,
        channel:      channel ?? 'in_app',
        language:     language ?? null,
        sent_at:      new Date().toISOString(),
        status:       'sent',
        dedup_key:    dedupKey ?? null,
      })
      .select('id, created_at')
      .single();

    if (error) {
      console.error('[activity] Failed to create activity:', type, error.message);
      return null;
    }
    return data;
  } catch (err) {
    console.error('[activity] createActivity unexpected error (silent):', err.message);
    return null;
  }
}

/**
 * Checks whether an activity of a given type already exists matching the given
 * metadata (jsonb containment). Used by cron jobs (e.g. "pass expiring in 3 days")
 * to avoid re-notifying the same event on every run.
 */
export async function activityExistsForMetadata(type, metadataMatch) {
  const { data, error } = await supabaseAdmin
    .from('activities')
    .select('id')
    .eq('type', type)
    .contains('metadata', metadataMatch)
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error('[activity] activityExistsForMetadata error:', error.message);
    return false;
  }
  return !!data;
}

/**
 * Resolves the deep-link target for an activity from its type definition +
 * the event's metadata. `idKey: null` means the target is the customer
 * themselves (account-scoped events); otherwise the id is read off metadata.
 */
function resolveTarget(definition, customerId, metadata) {
  const target = definition.target;
  if (!target) return { target_type: null, target_id: null };
  return {
    target_type: target.type,
    target_id:   target.idKey ? (metadata?.[target.idKey] ?? null) : customerId,
  };
}

function toActivityPayload(row) {
  return {
    id:          row.id,
    category:    row.category,
    icon:        row.icon,
    color:       row.color,
    title:       row.title,
    description: row.description,
    created_at:  row.created_at,
    is_read:     row.is_read,
    target_type: row.target_type,
    target_id:   row.target_id,
    target_params: row.metadata ?? {},
    status: {
      label: row.status_label,
      tone:  row.status_tone,
    },
  };
}

/**
 * Lists a customer's activities, newest first, optionally filtered by
 * category and/or type. `category` is coarse (e.g. 'benefits' covers
 * matching_benefit, benefit_accepted/rejected/expired, benefit_expiring_soon
 * all at once) — pass `type` (a single ACTIVITY_TYPE or an array of them)
 * when a caller needs to distinguish between those, e.g. the My LC "For You"
 * strip filtering to just `matching_benefit`.
 */
export async function listCustomerActivities(customerId, { page = 1, limit = 20, category, type } = {}) {
  const offset = (page - 1) * limit;

  let query = supabaseAdmin
    .from('activities')
    .select(
      'id, category, icon, color, title, description, status_label, status_tone, created_at, is_read, target_type, target_id, metadata',
      { count: 'exact' },
    )
    .eq('customer_id', customerId)
    .eq('channel', 'in_app')
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (category) query = query.eq('category', category);
  if (Array.isArray(type)) query = query.in('type', type);
  else if (type) query = query.eq('type', type);

  const [{ data, error, count }, unread_count] = await Promise.all([
    query,
    countUnreadActivities(customerId),
  ]);
  if (error) throw error;

  return {
    data:  (data ?? []).map(toActivityPayload),
    total: count ?? 0,
    page,
    limit,
    unread_count,
  };
}

/**
 * Lean, unpaginated lookup of a customer's unread in-app activities matching
 * one or more types, keyed by their `deal_id` — used internally by the My LC
 * "For You" strip to tag benefits as new/updated without going through the
 * paginated listCustomerActivities() response shape.
 */
export async function getUnreadActivityDealIdsByType(customerId, types) {
  const { data, error } = await supabaseAdmin
    .from('activities')
    .select('deal_id, type, created_at')
    .eq('customer_id', customerId)
    .eq('channel', 'in_app')
    .eq('is_read', false)
    .in('type', types)
    .not('deal_id', 'is', null);

  if (error) throw error;
  return data ?? [];
}

/**
 * Unread badge count for a customer — used by the list response above and
 * the dedicated /unread-count endpoint (polled independently of the list).
 */
export async function countUnreadActivities(customerId) {
  const { count, error } = await supabaseAdmin
    .from('activities')
    .select('id', { count: 'exact', head: true })
    .eq('customer_id', customerId)
    .eq('channel', 'in_app')
    .eq('is_read', false);

  if (error) throw error;
  return count ?? 0;
}

/**
 * Marks a single activity read. Scoped to customerId so a customer can only
 * mark their own activities. No-op (returns false) if not found/not theirs.
 */
export async function markActivityRead(customerId, activityId) {
  const { data, error } = await supabaseAdmin
    .from('activities')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('id', activityId)
    .eq('customer_id', customerId)
    .select('id')
    .maybeSingle();

  if (error) throw error;
  return !!data;
}

/**
 * Marks an activity clicked (deep-link followed). Scoped to customerId.
 */
export async function markActivityClicked(customerId, activityId) {
  const { data, error } = await supabaseAdmin
    .from('activities')
    .update({ clicked_at: new Date().toISOString() })
    .eq('id', activityId)
    .eq('customer_id', customerId)
    .select('id')
    .maybeSingle();

  if (error) throw error;
  return !!data;
}

/**
 * Marks every unread activity read for a customer — called when the
 * Activity page opens ("mark all seen").
 */
export async function markAllActivitiesRead(customerId) {
  const { error } = await supabaseAdmin
    .from('activities')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('customer_id', customerId)
    .eq('channel', 'in_app')
    .eq('is_read', false);

  if (error) throw error;
  return true;
}
