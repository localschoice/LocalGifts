import crypto from 'crypto';
import supabase from '../config/supabaseAdmin.js';
import { isLocationOpenNow } from './fulfilment.service.js';
import { logAuditEvent } from './audit.service.js';
import { AUDIT_ACTION, ENTITY_TYPE, ACTOR_TYPE } from '../constants/auditEvents.js';
import { enqueueBusinessUpdate, buildDisplayableChanges } from './businessUpdateQueue.service.js';

// Same "before/after, only the fields that actually changed" shape
// adminGive.gift.service.js:updateBaseFields already established for
// GIFT_BASE_FIELDS_UPDATED — reused here, not reinvented, for the generic
// Locations edit endpoint's own equivalent gap (see AUDIT_ACTION.
// LOCATION_FIELDS_UPDATED's own doc comment for why this was missing).
function pickChanged(a, b) {
  const out = {};
  for (const key of Object.keys(b)) {
    if (JSON.stringify(a?.[key]) !== JSON.stringify(b[key])) out[key] = a?.[key] ?? null;
  }
  return out;
}

const FRONTEND_URL = () => process.env.FRONTEND_URL || 'http://localhost:3000';

const buildScanUrl   = (scan_token) =>
  scan_token ? `${FRONTEND_URL()}/scan/${scan_token}`  : null;

const buildClaimUrl  = (scan_token) =>
  scan_token ? `${FRONTEND_URL()}/claim/${scan_token}` : null;

const buildAcceptUrl = (dashboard_token) =>
  dashboard_token ? `${FRONTEND_URL()}/vendor/claims/${dashboard_token}` : null;

const slugify = (str) => {
  return str
    .toString()
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
};

export const checkSlugExists = async (slug) => {
  const { data, error } = await supabase
    .from('locations')
    .select('id')
    .eq('slug', slug)
    .maybeSingle();
    
  if (error) throw error;
  return !!data;
};

export const generateUniqueSlug = async (name) => {
  const baseSlug = slugify(name);
  let slug = baseSlug;
  let counter = 2;
  
  while (await checkSlugExists(slug)) {
    slug = `${baseSlug}-${counter}`;
    counter++;
  }
  
  return slug;
};

export const getAllLocations = async ({ status }) => {
  let query = supabase
    .from('locations')
    .select(`
      *,
      deals(id),
      partners(id, name, dashboard_token),
      main_category:main_categories(id, name, slug),
      city_detail:cities(id, name, area:areas(id, name)),
      primary_label:category_labels!primary_label_id(id, name),
      location_secondary_labels(label_id, label:category_labels(id, name))
    `)
    .order('created_at', { ascending: false });

  if (status === 'active') {
    query = query.eq('active', true);
  } else if (status === 'inactive') {
    query = query.eq('active', false);
  }

  const { data, error } = await query;

  if (error) throw error;

  return data.map(loc => ({
    ...loc,
    deal_count: loc.deals ? loc.deals.length : 0,
    deals: undefined,
    partner: loc.partners ?? null,
    partners: undefined,
    city: loc.city_detail?.name ?? null,
    city_detail: loc.city_detail ?? null,
    primary_label: loc.primary_label ?? null,
    secondary_labels: (loc.location_secondary_labels ?? []).map(r => r.label).filter(Boolean),
    secondary_label_ids: (loc.location_secondary_labels ?? []).map(r => r.label_id),
    location_secondary_labels: undefined,
    scan_url:   buildScanUrl(loc.scan_token),
    claim_url:  buildClaimUrl(loc.scan_token),
    accept_url: buildAcceptUrl(loc.partners?.dashboard_token),
  }));
};

export const createLocation = async (locationData) => {
  const scan_token = crypto.randomBytes(32).toString('hex');

  const { data, error } = await supabase
    .from('locations')
    .insert({ ...locationData, scan_token })
    .select()
    .single();

  if (error) throw error;
  return { ...data, scan_url: buildScanUrl(data.scan_token), claim_url: buildClaimUrl(data.scan_token) };
};

export const getLocationById = async (id) => {
  const { data, error } = await supabase
    .from('locations')
    .select(`
      *,
      partners(id, name, dashboard_token, onboarding_status),
      main_category:main_categories(id, name, slug),
      city_detail:cities(id, name, area:areas(id, name)),
      primary_label:category_labels!primary_label_id(id, name),
      location_secondary_labels(label_id, label:category_labels(id, name))
    `)
    .eq('id', id)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  return {
    ...data,
    partner: data.partners ?? null,
    partners: undefined,
    city: data.city_detail?.name ?? null,
    city_detail: data.city_detail ?? null,
    primary_label: data.primary_label ?? null,
    secondary_labels: (data.location_secondary_labels ?? []).map(r => r.label).filter(Boolean),
    secondary_label_ids: (data.location_secondary_labels ?? []).map(r => r.label_id),
    location_secondary_labels: undefined,
    scan_url: buildScanUrl(data.scan_token),
    claim_url: buildClaimUrl(data.scan_token),
    accept_url: buildAcceptUrl(data.partners?.dashboard_token),
  };
};

export const setLocationSecondaryLabels = async (locationId, labelIds) => {
  const { error: deleteError } = await supabase
    .from('location_secondary_labels')
    .delete()
    .eq('location_id', locationId);
  if (deleteError) throw deleteError;

  if (!labelIds || labelIds.length === 0) return;

  const rows = labelIds.map(label_id => ({ location_id: locationId, label_id }));
  const { error: insertError } = await supabase
    .from('location_secondary_labels')
    .insert(rows);
  if (insertError) throw insertError;
};

// `adminId` is optional (defaulted) so the two other real callers of this
// function (admin.give-business.controller.js's own coordinate/notes
// edits, which already log their own dedicated audit events —
// LOCATION_COORDINATES_CORRECTED — under a different action name) don't
// get a second, duplicate audit row for the same edit.
export const updateLocation = async (id, locationData, { adminId } = {}) => {
  const { data: before } = await supabase.from('locations').select('*').eq('id', id).maybeSingle();

  // A4: the Admin forms hold one range for all days, so saving one must not flatten a schedule the business set per day in `weekly_hours`.
  if (before?.weekly_hours) {
    locationData = { ...locationData };
    delete locationData.opening_hours;
  }

  const { data, error } = await supabase
    .from('locations')
    .update(locationData)
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;

  // `audit_events.partner_id` is NOT NULL — a location genuinely can have
  // no partner (an admin-created, not-yet-claimed listing), and that's a
  // real, valid state this skips rather than logging a doomed insert.
  const partnerId = before?.partner_id ?? data.partner_id;
  if (adminId && before && partnerId) {
    const changed = pickChanged(before, data);
    if (Object.keys(changed).length > 0) {
      await logAuditEvent({
        partnerId: before.partner_id ?? data.partner_id,
        entityType: ENTITY_TYPE.LOCATION,
        entityId: id,
        action: AUDIT_ACTION.LOCATION_FIELDS_UPDATED,
        actorId: adminId,
        actorType: ACTOR_TYPE.ADMIN,
        metadata: { before: changed, after: pickChanged(data, before) },
      });

      // Review-doc item 5 ("Modern Email Templates") E16 "Business Update"
      // — direct user request: queue this edit for the debounced digest
      // email (jobs/lgBusinessUpdateDigest.js) rather than emailing on
      // every single save. Fire-and-forget — enqueueBusinessUpdate already
      // never throws.
      enqueueBusinessUpdate({
        partnerId,
        entityType: 'location',
        entityId: id,
        entityLabel: data.name,
        fieldChanges: buildDisplayableChanges(before, data, Object.keys(changed)),
      });
    }
  }

  return data;
};

export const toggleLocationActive = async (id) => {
  const loc = await getLocationById(id);
  if (!loc) return null;

  // Same real bypass fix as updateLocation's own guard in the controller
  // (direct user-found bug: "can i go live without approving payout
  // details?") — this quick "toggle active" action can only ever
  // DEACTIVATE a location whose partner hasn't completed onboarding;
  // activating one is exclusively confirm_partner_go_live's job (migration
  // 142, all 9 guards including payout verification).
  if (!loc.active) {
    const ownerStatus = loc.partner?.onboarding_status;
    if (ownerStatus && ownerStatus !== 'live') {
      const err = new Error(`This business has not completed onboarding yet (status: ${ownerStatus}) — use Confirm Go Live on the Onboarding review page instead of activating the location directly.`);
      err.code = 'onboarding_not_complete';
      err.status = 409;
      throw err;
    }
  }

  const { data, error } = await supabase
    .from('locations')
    .update({ active: !loc.active })
    .eq('id', id)
    .select('id, active, opening_hours, weekly_hours, timezone, location_special_dates(date, end_date, closed, open_time, close_time, periods)')
    .single();

  if (error) throw error;

  // Same computed "open right now" field the public location endpoints return
  // (locations.service.js's attachLabels) — honors a same-day special_dates
  // closure/adjusted-hours override, not just the recurring opening_hours schedule.
  // Toggling `active` (visibility) is independent of this — a location can be
  // both visible and closed for the day, or hidden and "open" per its schedule.
  const special_dates = data.location_special_dates ?? [];
  return {
    id: data.id,
    active: data.active,
    is_open_now: isLocationOpenNow({ opening_hours: data.opening_hours, weekly_hours: data.weekly_hours, timezone: data.timezone, special_dates }),
  };
};

export const addLocationImage = async (id, url) => {
  const loc = await getLocationById(id);
  if (!loc) return null;

  const images = Array.isArray(loc.images) ? [...loc.images] : [];
  images.push(url);

  const { data, error } = await supabase
    .from('locations')
    .update({ images })
    .eq('id', id)
    .select('images')
    .single();

  if (error) throw error;
  return data;
};

export const removeLocationImage = async (id, url) => {
  const loc = await getLocationById(id);
  if (!loc) return null;

  let images = Array.isArray(loc.images) ? [...loc.images] : [];
  images = images.filter(img => img !== url);

  const { data, error } = await supabase
    .from('locations')
    .update({ images })
    .eq('id', id)
    .select('images')
    .single();

  if (error) throw error;
  return data;
};

const getMenu = (loc) => ({
  images: [],
  pdf_url: null,
  external_link: null,
  ...(loc.menu || {}),
});

export const addMenuImage = async (id, url) => {
  const loc = await getLocationById(id);
  if (!loc) return null;

  const menu = getMenu(loc);
  menu.images = [...menu.images, url];

  const { data, error } = await supabase
    .from('locations')
    .update({ menu })
    .eq('id', id)
    .select('menu')
    .single();

  if (error) throw error;
  return data;
};

export const removeMenuImage = async (id, url) => {
  const loc = await getLocationById(id);
  if (!loc) return null;

  const menu = getMenu(loc);
  menu.images = menu.images.filter(img => img !== url);

  const { data, error } = await supabase
    .from('locations')
    .update({ menu })
    .eq('id', id)
    .select('menu')
    .single();

  if (error) throw error;
  return data;
};

export const setMenuPdf = async (id, pdfUrl) => {
  const loc = await getLocationById(id);
  if (!loc) return null;

  const menu = { ...getMenu(loc), pdf_url: pdfUrl };

  const { data, error } = await supabase
    .from('locations')
    .update({ menu })
    .eq('id', id)
    .select('menu')
    .single();

  if (error) throw error;
  return data;
};

export const clearMenuPdf = async (id) => {
  const loc = await getLocationById(id);
  if (!loc) return null;

  const menu = { ...getMenu(loc), pdf_url: null };

  const { data, error } = await supabase
    .from('locations')
    .update({ menu })
    .eq('id', id)
    .select('menu')
    .single();

  if (error) throw error;
  return { menu, existing_pdf_url: loc.menu?.pdf_url || null };
};

export const setMenuExternalLink = async (id, link) => {
  const loc = await getLocationById(id);
  if (!loc) return null;

  const menu = { ...getMenu(loc), external_link: link };

  const { data, error } = await supabase
    .from('locations')
    .update({ menu })
    .eq('id', id)
    .select('menu')
    .single();

  if (error) throw error;
  return data;
};

export const clearMenuExternalLink = async (id) => {
  const loc = await getLocationById(id);
  if (!loc) return null;

  const menu = { ...getMenu(loc), external_link: null };

  const { data, error } = await supabase
    .from('locations')
    .update({ menu })
    .eq('id', id)
    .select('menu')
    .single();

  if (error) throw error;
  return data;
};
