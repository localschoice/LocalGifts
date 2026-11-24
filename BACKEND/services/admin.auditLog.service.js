/**
 * services/admin.auditLog.service.js
 *
 * LocalGifts 1.0 LG Admin: "Audit logs and recovery actions" - ONE place to read the whole audit trail. Until now the trail could only be read
 * per business (`GET /api/admin/partners/:id/audit-events`). This reads both tables, read-only:
 *   - `audit_events`            business-scoped actions (gifts, onboarding, payouts, deliveries, refunds, redemptions, team, ...)
 *   - `give_admin_audit_events` platform-wide Give Admin actions (taxonomy edits) that belong to no single business
 * Both are immutable (a database trigger refuses UPDATE/DELETE), so this is a faithful record. Every row is enriched with the business name and a
 * readable actor (admin e-mail, or the business user / customer's name) so a reader never has to look an id up by hand.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { AUDIT_ACTION_KEYS, ACTOR_TYPE_KEYS } from '../constants/auditEvents.js';
import { PLATFORM_AUDIT_ACTION_KEYS } from '../constants/platformAuditEvents.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const badRequest = (message) => Object.assign(new Error(message), { status: 400, code: 'invalid_filter' });

export const AUDIT_SOURCES = ['all', 'business', 'platform'];

/** What the filter dropdowns can offer: every action either table can hold, and every actor type. */
export function getAuditLogOptions() {
  return { actions: [...new Set([...AUDIT_ACTION_KEYS, ...PLATFORM_AUDIT_ACTION_KEYS])].sort(), actor_types: [...ACTOR_TYPE_KEYS].sort(), sources: AUDIT_SOURCES };
}

async function resolvePartnerFilter({ partnerId, q }) {
  // `q`: a business name (partial), or an id (business / the thing that was acted on). Returns { partnerIds | null, entityId | null }.
  if (partnerId) return { partnerIds: [partnerId], entityId: null };
  const term = (q ?? '').trim();
  if (!term) return { partnerIds: null, entityId: null };
  if (UUID.test(term)) return { partnerIds: null, entityId: term, orPartnerId: term };
  const { data, error } = await supabaseAdmin.from('partners').select('id').ilike('name', `%${term.replace(/[%,()]/g, ' ')}%`).limit(200);
  if (error) throw error;
  return { partnerIds: (data ?? []).map((p) => p.id), entityId: null };
}

async function queryBusiness(filters, take) {
  let query = supabaseAdmin.from('audit_events').select('*', { count: 'exact' }).order('created_at', { ascending: false }).range(0, take - 1);
  const { partnerIds, entityId, orPartnerId } = filters.resolved;
  if (orPartnerId) query = query.or(`entity_id.eq.${entityId},partner_id.eq.${orPartnerId}`);
  else if (partnerIds) {
    if (!partnerIds.length) return { rows: [], count: 0 };
    query = query.in('partner_id', partnerIds);
  }
  if (filters.entityType) query = query.eq('entity_type', filters.entityType);
  if (filters.action) query = query.eq('action', filters.action);
  if (filters.actorType) query = query.eq('actor_type', filters.actorType);
  if (filters.from) query = query.gte('created_at', filters.from);
  if (filters.to) query = query.lte('created_at', filters.to);
  const { data, error, count } = await query;
  if (error) throw error;
  return { rows: (data ?? []).map((r) => ({ ...r, source: 'business' })), count: count ?? 0 };
}

async function queryPlatform(filters, take) {
  // Platform events have no business and an admin as the only actor type, so any business filter or a non-admin actor filter matches nothing.
  const { partnerIds, orPartnerId } = filters.resolved;
  if ((partnerIds && !orPartnerId) || (filters.actorType && filters.actorType !== 'admin')) return { rows: [], count: 0 };
  let query = supabaseAdmin.from('give_admin_audit_events').select('*', { count: 'exact' }).order('created_at', { ascending: false }).range(0, take - 1);
  if (orPartnerId) query = query.eq('entity_id', filters.resolved.entityId);
  if (filters.entityType) query = query.eq('entity_type', filters.entityType);
  if (filters.action) query = query.eq('action', filters.action);
  if (filters.from) query = query.gte('created_at', filters.from);
  if (filters.to) query = query.lte('created_at', filters.to);
  const { data, error, count } = await query;
  if (error) throw error;
  return { rows: (data ?? []).map((r) => ({ ...r, partner_id: null, actor_type: 'admin', source: 'platform' })), count: count ?? 0 };
}

async function enrich(rows) {
  const partnerIds = [...new Set(rows.map((r) => r.partner_id).filter(Boolean))];
  const adminIds = [...new Set(rows.filter((r) => r.actor_id && r.actor_type === 'admin').map((r) => r.actor_id))];
  const profileIds = [...new Set(rows.filter((r) => r.actor_id && r.actor_type !== 'admin').map((r) => r.actor_id))];
  const [partners, admins, profiles] = await Promise.all([
    partnerIds.length ? supabaseAdmin.from('partners').select('id, name').in('id', partnerIds) : { data: [] },
    adminIds.length ? supabaseAdmin.from('admin_users').select('id, email').in('id', adminIds) : { data: [] },
    profileIds.length ? supabaseAdmin.from('profiles').select('id, name, email').in('id', profileIds) : { data: [] },
  ]);
  const partnerName = new Map((partners.data ?? []).map((p) => [p.id, p.name]));
  const adminEmail = new Map((admins.data ?? []).map((a) => [a.id, a.email]));
  const profile = new Map((profiles.data ?? []).map((p) => [p.id, p]));
  return rows.map((r) => {
    const p = r.actor_id && r.actor_type !== 'admin' ? profile.get(r.actor_id) : null;
    return {
      ...r,
      partner_name: r.partner_id ? partnerName.get(r.partner_id) ?? null : null,
      actor_label: r.actor_type === 'admin' ? adminEmail.get(r.actor_id) ?? 'Admin' : p ? (p.name ? `${p.name} (${p.email})` : p.email) : r.actor_type === 'system' ? 'System' : null,
    };
  });
}

export async function listGlobalAuditLog({ source = 'all', partnerId, q, entityType, action, actorType, from, to, page = 1, limit = 25 } = {}) {
  if (!AUDIT_SOURCES.includes(source)) throw badRequest(`Unknown source: ${source}`);
  if (action && !AUDIT_ACTION_KEYS.includes(action) && !PLATFORM_AUDIT_ACTION_KEYS.includes(action)) throw badRequest(`Unknown action: ${action}`);
  if (actorType && !ACTOR_TYPE_KEYS.includes(actorType)) throw badRequest(`Unknown actor type: ${actorType}`);
  if (partnerId && !UUID.test(partnerId)) throw badRequest('partner_id must be an id');
  for (const [name, value] of [['from', from], ['to', to]]) if (value && Number.isNaN(Date.parse(value))) throw badRequest(`${name} is not a date`);

  const filters = { entityType, action, actorType, from, to, resolved: await resolvePartnerFilter({ partnerId, q }) };
  const take = page * limit; // each table is read up to the end of the requested page, then the two are merged newest-first
  const [business, platform] = await Promise.all([
    source === 'platform' ? { rows: [], count: 0 } : queryBusiness(filters, take),
    source === 'business' ? { rows: [], count: 0 } : queryPlatform(filters, take),
  ]);
  const merged = [...business.rows, ...platform.rows].sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));
  const pageRows = merged.slice((page - 1) * limit, page * limit);
  return { events: await enrich(pageRows), page, limit, total: business.count + platform.count };
}
