/**
 * services/websitePhase.service.js
 *
 * W04 addendum "Website launch-phase logic": the public website is either in PRE_LAUNCH ("/" is the Business Sales Page, Coming Soon
 * is public) or LIVE ("/" is the consumer platform, Coming Soon redirects). Stored as one row in the existing site_settings table
 * under `website_phase`; no row means PRE_LAUNCH, so nothing has to be seeded and a fresh database can never start out LIVE.
 *
 * This setting only decides what the public website shows. Changing it touches no business, location or Gift row, so a switch
 * cannot publish anything that has not been approved.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { logGiveAdminAuditEvent } from './adminGive.audit.service.js';
import { PLATFORM_AUDIT_ACTION, PLATFORM_ENTITY_TYPE } from '../constants/platformAuditEvents.js';

export const WEBSITE_PHASE = { PRE_LAUNCH: 'PRE_LAUNCH', LIVE: 'LIVE' };

const SETTING_KEY = 'website_phase';
// give_admin_audit_events.entity_id is a uuid and this setting has no row id of its own, so every phase change shares this fixed id.
const AUDIT_ENTITY_ID = '00000000-0000-4000-8000-000000000204';

const isPhase = (value) => Object.values(WEBSITE_PHASE).includes(value);

export async function getWebsitePhase() {
  const { data, error } = await supabaseAdmin
    .from('site_settings')
    .select('value, updated_at, updated_by')
    .eq('key', SETTING_KEY)
    .maybeSingle();
  if (error) throw error;

  return {
    phase: isPhase(data?.value) ? data.value : WEBSITE_PHASE.PRE_LAUNCH,
    updated_at: data?.updated_at ?? null,
    updated_by: data?.updated_by ?? null,
  };
}

/**
 * The caller has to repeat the target phase in `confirm`, and going LIVE also needs `ownerApproved`, because the client requires
 * explicit approval for that switch. A request can therefore never flip the site by accident (a retried or half-built call).
 */
export async function setWebsitePhase({ phase, confirm, ownerApproved, admin }) {
  if (!isPhase(phase)) return { ok: false, status: 400, error: 'invalid_phase' };
  if (confirm !== phase) return { ok: false, status: 400, error: 'confirmation_required' };
  if (phase === WEBSITE_PHASE.LIVE && ownerApproved !== true) return { ok: false, status: 400, error: 'owner_approval_required' };

  const current = await getWebsitePhase();
  if (current.phase === phase) return { ok: true, ...current };

  const { data, error } = await supabaseAdmin
    .from('site_settings')
    .upsert({ key: SETTING_KEY, value: phase, updated_by: admin?.email ?? null }, { onConflict: 'key' })
    .select('value, updated_at, updated_by')
    .single();
  if (error) throw error;

  await logGiveAdminAuditEvent({
    entityType: PLATFORM_ENTITY_TYPE.WEBSITE_PHASE,
    entityId: AUDIT_ENTITY_ID,
    action: PLATFORM_AUDIT_ACTION.WEBSITE_PHASE_CHANGED,
    actorId: admin?.sub,
    metadata: { from: current.phase, to: phase, owner_approved: phase === WEBSITE_PHASE.LIVE },
  });

  return { ok: true, phase: data.value, updated_at: data.updated_at, updated_by: data.updated_by };
}

/**
 * Coming Soon "For businesses" button (client, 28 Dec 2026). Hidden by default: no row, or anything other than `true`, means hidden.
 * One switch for NL and EN. It only hides the button on the Coming Soon page; the Business page itself stays reachable at /business.
 */
const BUSINESS_BUTTON_KEY = 'coming_soon_business_button';
const BUSINESS_BUTTON_AUDIT_ID = '00000000-0000-4000-8000-000000000281';

export async function getComingSoonBusinessButton() {
  const { data, error } = await supabaseAdmin
    .from('site_settings')
    .select('value, updated_at, updated_by')
    .eq('key', BUSINESS_BUTTON_KEY)
    .maybeSingle();
  if (error) throw error;
  return { show: data?.value === true, updated_at: data?.updated_at ?? null, updated_by: data?.updated_by ?? null };
}

export async function setComingSoonBusinessButton({ show, admin }) {
  if (typeof show !== 'boolean') return { ok: false, status: 400, error: 'invalid_value' };
  const current = await getComingSoonBusinessButton();
  if (current.show === show) return { ok: true, ...current };

  const { data, error } = await supabaseAdmin
    .from('site_settings')
    .upsert({ key: BUSINESS_BUTTON_KEY, value: show, updated_by: admin?.email ?? null }, { onConflict: 'key' })
    .select('value, updated_at, updated_by')
    .single();
  if (error) throw error;

  await logGiveAdminAuditEvent({
    entityType: PLATFORM_ENTITY_TYPE.WEBSITE_PHASE,
    entityId: BUSINESS_BUTTON_AUDIT_ID,
    action: PLATFORM_AUDIT_ACTION.COMING_SOON_BUSINESS_BUTTON_CHANGED,
    actorId: admin?.sub,
    metadata: { from: current.show, to: show },
  });

  return { ok: true, show: data.value === true, updated_at: data.updated_at, updated_by: data.updated_by };
}
