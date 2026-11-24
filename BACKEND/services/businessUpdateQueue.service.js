/**
 * services/businessUpdateQueue.service.js
 *
 * Review-doc item 5 ("Modern Email Templates") E16 "Business Update" —
 * direct user request: admin can correct a business's details from several
 * different admin surfaces (the onboarding Review Detail page, the general
 * /admin/locations/:id page, /admin/give/gifts/:id), and the business
 * should get exactly ONE email summarising everything that changed, not
 * one email per individual field save.
 *
 * Design: `enqueueBusinessUpdate` is called from the two real admin-edit
 * service functions that already compute a before/after diff —
 * admin.locations.service.js:updateLocation (when an adminId is present —
 * a business editing its own profile never enqueues) and
 * adminGive.gift.service.js:updateBaseFields (admin-only by construction).
 * A debounce-based digest job (jobs/lgBusinessUpdateDigest.js) then finds
 * every partner whose MOST RECENT pending row is older than
 * DEBOUNCE_MINUTES — i.e. the admin has stopped actively editing — sends
 * one combined email listing every changed field across every entity, and
 * marks the whole batch notified. No new admin "I'm done editing" button
 * needed; the quiet period itself is the real, inferred "done" signal.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';

// Review-doc "LG - Review" doesn't specify a window; 10 minutes is a
// reasonable one-time default (long enough to cover a multi-field edit
// across a few saves, short enough that the business hears about a real
// correction same-day) — disclosed as a judgment call, not a spec'd number,
// easy to change in this one place.
const DEBOUNCE_MINUTES = 10;

// Deliberately NOT every column `updateLocation`/`updateBaseFields` could
// technically touch — only fields a business owner would recognise and
// care about, with a real human label. Any field_changes key not in this
// map is silently dropped at enqueue time (see buildDisplayableChanges) —
// never shown as a raw DB column name or a bare uuid.
const FIELD_LABELS = {
  en: {
    name: 'Business name',
    address: 'Address',
    phone: 'Phone number',
    email: 'Contact email',
    website: 'Website',
    description_nl: 'Description (Dutch)',
    description_en: 'Description (English)',
    category: 'Category',
    opening_hours: 'Opening hours',
    title_nl: 'Gift title (Dutch)',
    title_en: 'Gift title (English)',
    price_cents: 'Price',
    value_cents: 'Gift value',
    offer_conditions_nl: 'Terms & conditions (Dutch)',
    offer_conditions_en: 'Terms & conditions (English)',
    validity_days: 'Validity (days)',
    end_date: 'End date',
    quantity_limit: 'Quantity limit',
  },
  nl: {
    name: 'Bedrijfsnaam',
    address: 'Adres',
    phone: 'Telefoonnummer',
    email: 'Contact-e-mailadres',
    website: 'Website',
    description_nl: 'Omschrijving (Nederlands)',
    description_en: 'Omschrijving (Engels)',
    category: 'Categorie',
    opening_hours: 'Openingstijden',
    title_nl: 'Gift-titel (Nederlands)',
    title_en: 'Gift-titel (Engels)',
    price_cents: 'Prijs',
    value_cents: 'Giftwaarde',
    offer_conditions_nl: 'Voorwaarden (Nederlands)',
    offer_conditions_en: 'Voorwaarden (Engels)',
    validity_days: 'Geldigheid (dagen)',
    end_date: 'Einddatum',
    quantity_limit: 'Max. aantal',
  },
};

const CENTS_FIELDS = new Set(['price_cents', 'value_cents']);

function formatFieldValue(field, value) {
  if (value == null) return '—';
  if (CENTS_FIELDS.has(field)) return `€${(Number(value) / 100).toFixed(2)}`;
  return String(value);
}

/**
 * Builds the enqueue-ready `field_changes` shape from a plain before/after
 * diff (e.g. `pickChanged(before, after)` / `pickChanged(after, before)`
 * pairs already computed by the caller for its own audit log) — only keeps
 * keys present in FIELD_LABELS, formats cents fields as euros, and skips a
 * field whose before/after are both empty/unchanged after formatting.
 *
 * @param {object} before - full "before" row
 * @param {object} after - full "after" row
 * @param {string[]} changedKeys - the keys that actually differ (e.g. Object.keys(pickChanged(after, before)))
 * @returns {object|null} null when nothing displayable changed
 */
export function buildDisplayableChanges(before, after, changedKeys) {
  const out = {};
  for (const key of changedKeys) {
    if (!FIELD_LABELS.en[key]) continue; // not a business-facing field — e.g. sort_order, image_url, coordinates
    out[key] = {
      // Both locales baked in here (not just the field key) so
      // lib/email.js can render the digest without importing this
      // services/-layer label map — lib/ has no existing precedent for
      // importing from services/ anywhere in this codebase, kept that way.
      label_en: FIELD_LABELS.en[key],
      label_nl: FIELD_LABELS.nl[key],
      before: formatFieldValue(key, before?.[key]),
      after: formatFieldValue(key, after?.[key]),
    };
  }
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * @param {object} opts
 * @param {string} opts.partnerId
 * @param {'location'|'gift'} opts.entityType
 * @param {string} opts.entityId
 * @param {string} [opts.entityLabel] - e.g. the location name or gift title, for the digest email's own grouping headers
 * @param {object|null} opts.fieldChanges - from buildDisplayableChanges; a no-op if null/empty
 */
export async function enqueueBusinessUpdate({ partnerId, entityType, entityId, entityLabel, fieldChanges }) {
  if (!partnerId || !fieldChanges || Object.keys(fieldChanges).length === 0) return;
  try {
    const { error } = await supabaseAdmin.from('business_update_queue').insert({
      partner_id: partnerId,
      entity_type: entityType,
      entity_id: entityId,
      entity_label: entityLabel ?? null,
      field_changes: fieldChanges,
    });
    if (error) throw error;
  } catch (err) {
    // Never let this bookkeeping insert block or fail the real admin edit
    // it's attached to — same "log loudly, don't throw" posture
    // onboardingNotifications.service.js's own header comment establishes.
    console.error('[businessUpdateQueue] enqueueBusinessUpdate failed (non-fatal):', err.message);
  }
}

/**
 * jobs/lgBusinessUpdateDigest.js's own candidate query — every distinct
 * partner_id with pending rows whose latest edit is more than
 * DEBOUNCE_MINUTES old, so a partner an admin is still actively editing
 * isn't interrupted by a half-finished digest.
 *
 * Grouped/filtered in JS, not SQL — this table is admin-edit volume, not
 * customer-facing traffic, same "live computation over a small row count"
 * posture this codebase already takes at this scale elsewhere (see
 * lg.public.service.js's own header comment).
 */
export async function getDuePartnerIds() {
  const cutoff = new Date(Date.now() - DEBOUNCE_MINUTES * 60 * 1000).toISOString();

  const { data, error } = await supabaseAdmin
    .from('business_update_queue')
    .select('partner_id, created_at')
    .is('notified_at', null)
    .order('created_at', { ascending: false });
  if (error) throw error;

  const latestByPartner = new Map();
  for (const row of data ?? []) {
    if (!latestByPartner.has(row.partner_id)) latestByPartner.set(row.partner_id, row.created_at);
  }

  return [...latestByPartner.entries()]
    .filter(([, latestCreatedAt]) => latestCreatedAt <= cutoff)
    .map(([partnerId]) => partnerId);
}

/** All pending rows for one partner, oldest first — the digest's own content. */
export async function getPendingUpdatesForPartner(partnerId) {
  const { data, error } = await supabaseAdmin
    .from('business_update_queue')
    .select('id, entity_type, entity_id, entity_label, field_changes, created_at')
    .eq('partner_id', partnerId)
    .is('notified_at', null)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

/**
 * Marks exactly the given batch as notified — scoped to `notified_at IS
 * NULL` so a concurrent enqueue landing between the read and this write is
 * never silently swallowed into an already-sent digest (it stays pending
 * for the next sweep instead). Returns the ids this call really claimed:
 * A2, the digest job claims before it sends, so overlapping runs cannot both
 * send the same rows.
 */
export async function markUpdatesNotified(rowIds) {
  if (!rowIds?.length) return [];
  const { data, error } = await supabaseAdmin
    .from('business_update_queue')
    .update({ notified_at: new Date().toISOString() })
    .in('id', rowIds)
    .is('notified_at', null)
    .select('id');
  if (error) throw error;
  return (data ?? []).map((row) => row.id);
}

/** Gives a claim back after a failed send, so the next sweep tries again. */
export async function releaseUpdatesNotified(rowIds) {
  if (!rowIds?.length) return;
  const { error } = await supabaseAdmin.from('business_update_queue').update({ notified_at: null }).in('id', rowIds);
  if (error) throw error;
}
