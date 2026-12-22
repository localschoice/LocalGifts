/**
 * services/usageContact.service.js
 *
 * Gebruik & Contact V2.6 + Usage Selection Addendum (client brief 18 Dec 2026; client answers 22 Dec 2026), migration 271.
 *
 *   - Per Gift: the usage methods (gifts.usage_options, migration 237) and, for In de zaak / Afhalen, whether customers must get in touch
 *     first (gifts.usage_contact: none | recommended | required). Bezorgen and Aan huis always use direct contact. Optional extra
 *     instructions (NL / EN). A draft prefilled from the first Gift before the business confirmed its defaults is `usage_provisional` and
 *     must be reviewed before publishing.
 *   - Per location (Zaakvoorkeuren): the usual methods + contact rules copied into every new Gift (usage_defaults), their state
 *     (unset / deferred / confirmed), the preferred public contact channel, the one-time new-Gift shortcut dismissal, and the merchant
 *     declaration for the online booking / order link (book_link / order_link, migration 048).
 *   - Client answer 1: a Gift's methods stay limited to the business's Uitvoering preferences (applyUsageOptions).
 *   - Client answer 4: existing booking / order links stay visible while the business reviews them; the declaration is recorded and
 *     cleared on change, and the customer always sees the pay-again warning next to direct contact.
 *   - A call, a link or a method choice never reserves, orders, notifies or redeems anything.
 */
import crypto from 'node:crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { getBusinessUsageOptions, USAGE_OPTIONS } from './business.preferences.service.js';

export const CONTACT_RULES = ['none', 'recommended', 'required'];
/** Methods that carry a contact rule; the others always use direct contact. */
export const CONTACT_METHODS = ['on_site', 'pickup'];
export const DIRECT_CONTACT_METHODS = ['delivery', 'at_home'];
export const DEFAULTS_STATUS = ['unset', 'deferred', 'confirmed'];
export const CHANNELS = ['phone', 'email'];
const MAX_INSTRUCTIONS = 500;

const fail = (code, message, status = 400, extra = {}) => Object.assign(new Error(message), { code, status, ...extra });
const clean = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const missingColumn = (error) => error && (error.code === '42703' || /column .* does not exist/i.test(error.message ?? ''));

/** Known methods in the canonical order, without duplicates. */
export function normalizeMethods(raw) {
  if (!Array.isArray(raw)) return [];
  return USAGE_OPTIONS.filter((m) => raw.includes(m));
}

/**
 * A contact-rule object for exactly the selected on_site / pickup methods. `strict` requires an answer for each of them.
 * @returns {object|null} null when no selected method takes a rule.
 */
export function normalizeContact(methods, raw, { strict = true } = {}) {
  const needed = CONTACT_METHODS.filter((m) => methods.includes(m));
  if (!needed.length) return null;
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const m of needed) {
    const v = src[m];
    if (v == null || v === '') {
      if (strict) throw fail('usage_contact_required', 'Answer "Is vooraf contact nodig?" for In de zaak and Afhalen.', 400, { method: m });
      continue;
    }
    if (!CONTACT_RULES.includes(v)) throw fail('usage_contact_invalid', `Contact rule must be one of: ${CONTACT_RULES.join(', ')}`);
    out[m] = v;
  }
  return Object.keys(out).length ? out : null;
}

function cleanInstructions(v) {
  const s = clean(v);
  if (s && s.length > MAX_INSTRUCTIONS) throw fail('usage_instructions_too_long', `Instructions can be at most ${MAX_INSTRUCTIONS} characters.`);
  return s;
}

/**
 * Gift create / update: validates usage_contact + instructions against the Gift's methods (the ones in this request, else the saved ones).
 * Only selected methods are kept ("only send selected methods"). Changing a method keeps the rules that still apply. Mutates `fields`.
 */
export function applyUsageContact(fields, current = null) {
  const methods = normalizeMethods(fields.usage_options !== undefined ? fields.usage_options : current?.usage_options);
  if (fields.usage_contact !== undefined) {
    // Not strict here: "Concept opslaan" may save a half-answered step; the Gift Maker requires the answer and publishing checks it.
    fields.usage_contact = normalizeContact(methods, fields.usage_contact, { strict: false });
  } else if (fields.usage_options !== undefined && current?.usage_contact) {
    // methods changed, rules not sent: keep the retained rules of methods that are still selected
    fields.usage_contact = normalizeContact(methods, current.usage_contact, { strict: false });
  }
  for (const k of ['usage_instructions_nl', 'usage_instructions_en']) {
    if (fields[k] !== undefined) fields[k] = cleanInstructions(fields[k]);
  }
  if (fields.usage_provisional !== undefined) fields.usage_provisional = fields.usage_provisional === true;
}

/** Does any method of this Gift need the business to be reachable (rule recommended / required, or delivery / at home)? */
export function needsContact(methods, contact) {
  if (methods.some((m) => DIRECT_CONTACT_METHODS.includes(m))) return true;
  return CONTACT_METHODS.some((m) => methods.includes(m) && ['recommended', 'required'].includes(contact?.[m]));
}

/** Public contact of a location: its profile phone / email only (never a login address), preferred channel first. */
export function publicContact(location) {
  const phone = clean(location?.contact?.phone);
  const email = clean(location?.contact?.email);
  if (!phone && !email) return null;
  const preferred = location?.usage_contact_channel === 'email' && email ? 'email' : phone ? 'phone' : 'email';
  return { phone, email, preferred };
}

const httpsOnly = (u) => { const s = clean(u); try { return s && new URL(s).protocol === 'https:' ? s : null; } catch { return null; } };

/** Fingerprint of what the external-link declaration covers; any change clears the approval. */
export function declarationFingerprint(location) {
  return crypto.createHash('sha256').update(JSON.stringify([clean(location?.book_link), clean(location?.order_link), location?.usage_defaults?.instructions_nl ?? null, location?.usage_defaults?.instructions_en ?? null])).digest('hex').slice(0, 32);
}

/**
 * Publication check (V2.6 page 5): a Gift whose methods need contact cannot be published while the business has no public phone or
 * email; a provisional draft must be reviewed first. Existing live Gifts are untouched (only called on a new publication).
 * @returns {Promise<string|null>} an error message, or null.
 */
export async function usagePublishIssue(gift, locationId) {
  if (gift?.usage_provisional === true) return 'Review how this Gift can be used ("Hoe kan deze Gift worden gebruikt?") before publishing.';
  const methods = normalizeMethods(gift?.usage_options);
  if (!methods.length) return null; // legacy Gift without its own methods: unchanged behaviour
  // Rules started but not finished (a Gift without any rule is a legacy Gift: the saved reservation terms still apply).
  const rules = gift?.usage_contact;
  if (rules && CONTACT_METHODS.some((m) => methods.includes(m) && !rules[m])) return 'Answer "Is vooraf contact nodig?" for each way this Gift can be used.';
  if (!needsContact(methods, gift?.usage_contact)) return null;
  const { data: loc, error } = await supabaseAdmin.from('locations').select('contact').eq('id', locationId).maybeSingle();
  if (error) throw error;
  return publicContact(loc) ? null : 'Add a public phone number or email address to your business details first: customers need to be able to contact you for this Gift.';
}

// ─── Business defaults (Zaakvoorkeuren) ─────────────────────────────────────

const LOCATION_COLUMNS = 'id, partner_id, contact, book_link, order_link, usage_defaults, usage_defaults_status, usage_defaults_updated_at, usage_contact_channel, usage_shortcut_dismissed_at, external_link_declared_at, external_link_declared_for';

async function loadLocation(locationId) {
  const { data, error } = await supabaseAdmin.from('locations').select(LOCATION_COLUMNS).eq('id', locationId).maybeSingle();
  if (missingColumn(error)) throw fail('migration_pending', 'Business preferences are not available yet.', 503);
  if (error) throw error;
  if (!data) throw fail('not_found', 'Location not found', 404);
  return data;
}

/** The first Gift's explicit, reusable choices (only when the business really set them; never guessed from a category). */
async function firstGiftChoices(location) {
  const { data: partner } = await supabaseAdmin.from('partners').select('onboarding_gift_id').eq('id', location.partner_id).maybeSingle();
  if (!partner?.onboarding_gift_id) return null;
  const { data: gift, error } = await supabaseAdmin.from('gifts').select('id, usage_options, usage_contact, usage_instructions_nl, usage_instructions_en')
    .eq('id', partner.onboarding_gift_id).maybeSingle();
  if (missingColumn(error) || error || !gift) return null;
  const methods = normalizeMethods(gift.usage_options);
  if (!methods.length) return null;
  let contact = null;
  try { contact = normalizeContact(methods, gift.usage_contact, { strict: true }); } catch { contact = normalizeContact(methods, gift.usage_contact, { strict: false }); }
  const complete = !CONTACT_METHODS.some((m) => methods.includes(m)) || (contact && CONTACT_METHODS.every((m) => !methods.includes(m) || contact[m]));
  return { methods, contact, instructions_nl: gift.usage_instructions_nl ?? null, instructions_en: gift.usage_instructions_en ?? null, complete: !!complete };
}

function presentDefaults(d) {
  if (!d) return null;
  const methods = normalizeMethods(d.methods);
  return { methods, contact: normalizeContact(methods, d.contact, { strict: false }), instructions_nl: d.instructions_nl ?? null, instructions_en: d.instructions_en ?? null };
}

/** Everything the Zaakvoorkeuren page, the Home card and the new-Gift shortcut need. */
export async function getUsageDefaults(locationId, { canEdit = false } = {}) {
  const loc = await loadLocation(locationId);
  const [allowed, suggestion, partner] = await Promise.all([
    getBusinessUsageOptions(locationId),
    firstGiftChoices(loc),
    supabaseAdmin.from('partners').select('onboarding_status').eq('id', loc.partner_id).maybeSingle().then((r) => r.data),
  ]);
  const status = DEFAULTS_STATUS.includes(loc.usage_defaults_status) ? loc.usage_defaults_status : 'unset';
  const declaredValid = !!loc.external_link_declared_at && loc.external_link_declared_for === declarationFingerprint(loc);
  return {
    status,
    defaults: presentDefaults(loc.usage_defaults),
    updated_at: loc.usage_defaults_updated_at,
    suggestion, // first Gift's choices; `complete: false` = offer setup / Later only
    // Client answer 1: the methods a Gift may use (Kenmerken -> Uitvoering); null = preferences not available, all allowed.
    allowed_methods: allowed === null ? USAGE_OPTIONS : allowed.length ? allowed : ['on_site'],
    contact: { ...(publicContact(loc) ?? { phone: null, email: null, preferred: null }), channel: loc.usage_contact_channel ?? null },
    links: { book: clean(loc.book_link), order: clean(loc.order_link), declared: declaredValid, declared_at: declaredValid ? loc.external_link_declared_at : null },
    can_edit: canEdit,
    // First Business Center visit after Go Live: one inline Home card for an authorised editor until confirmed or "Later".
    home_card: canEdit && partner?.onboarding_status === 'live' && status === 'unset',
    // After "Later": one inline shortcut at the next new Gift, until dismissed.
    shortcut: canEdit && status === 'deferred' && !loc.usage_shortcut_dismissed_at,
  };
}

/**
 * Save the business defaults (Home card "Ja, opslaan", the Zaakvoorkeuren page, the new-Gift shortcut). Authorised editors only; a write
 * based on an older version is rejected (`stale_write`). Never touches existing drafts, published Gifts or purchased terms.
 */
export async function saveUsageDefaults(locationId, body, { actorId = null, canEdit = false } = {}) {
  if (!canEdit) throw fail('forbidden', 'Only owners and managers can change business preferences.', 403);
  const loc = await loadLocation(locationId);
  const ts = (v) => (v ? new Date(v).getTime() : null);
  if (body?.expected_updated_at !== undefined && ts(body.expected_updated_at) !== ts(loc.usage_defaults_updated_at)) {
    throw fail('stale_write', 'Someone else changed these preferences. Reload to see the latest version.', 409);
  }
  const methods = normalizeMethods(body?.methods);
  if (!methods.length) throw fail('usage_methods_required', 'Select at least one option.', 400);
  const allowed = await getBusinessUsageOptions(locationId);
  const offered = allowed === null ? USAGE_OPTIONS : allowed.length ? allowed : ['on_site'];
  const outside = methods.filter((m) => !offered.includes(m));
  if (outside.length) throw fail('usage_not_in_preferences', 'This usage option is not switched on under Kenmerken -> Uitvoering.', 400, { options: outside });
  const defaults = {
    methods,
    contact: normalizeContact(methods, body?.contact),
    instructions_nl: cleanInstructions(body?.instructions_nl),
    instructions_en: cleanInstructions(body?.instructions_en),
  };
  const now = new Date().toISOString();
  const patch = { usage_defaults: defaults, usage_defaults_status: 'confirmed', usage_defaults_updated_at: now, usage_defaults_updated_by: actorId };
  if (body?.channel !== undefined) {
    if (body.channel !== null && !CHANNELS.includes(body.channel)) throw fail('channel_invalid', 'Choose phone or email.');
    patch.usage_contact_channel = body.channel;
  }
  // Online booking / order link (optional, collapsed in the UI): HTTPS only; any change clears the declaration (V2.6 page 5).
  const next = { ...loc, usage_defaults: defaults };
  for (const [key, col] of [['book_link', 'book_link'], ['order_link', 'order_link']]) {
    if (body?.[key] === undefined) continue;
    const v = clean(body[key]);
    if (v && !httpsOnly(v)) throw fail('link_not_https', 'Use a secure link that starts with https://.');
    patch[col] = v;
    next[col] = v;
  }
  const fp = declarationFingerprint(next);
  if (body?.links_declared === true && (next.book_link || next.order_link)) {
    Object.assign(patch, { external_link_declared_at: now, external_link_declared_by: actorId, external_link_declared_for: fp });
  } else if (loc.external_link_declared_for && loc.external_link_declared_for !== fp) {
    Object.assign(patch, { external_link_declared_at: null, external_link_declared_by: null, external_link_declared_for: null });
  }
  // Conditional update: the version we checked is still the stored one (no lost update between read and write).
  let q = supabaseAdmin.from('locations').update(patch).eq('id', locationId);
  q = loc.usage_defaults_updated_at ? q.eq('usage_defaults_updated_at', loc.usage_defaults_updated_at) : q.is('usage_defaults_updated_at', null);
  const { data, error } = await q.select('id');
  if (error) throw error;
  if (!data?.length) throw fail('stale_write', 'Someone else changed these preferences. Reload to see the latest version.', 409);
  return getUsageDefaults(locationId, { canEdit });
}

/** Home card "Later": keep setup under Meer, offer the one-time shortcut at the next new Gift. */
export async function deferUsageDefaults(locationId, { canEdit = false } = {}) {
  if (!canEdit) throw fail('forbidden', 'Only owners and managers can change business preferences.', 403);
  const loc = await loadLocation(locationId);
  if (loc.usage_defaults_status === 'unset') {
    const { error } = await supabaseAdmin.from('locations').update({ usage_defaults_status: 'deferred' }).eq('id', locationId).eq('usage_defaults_status', 'unset');
    if (error) throw error;
  }
  return getUsageDefaults(locationId, { canEdit });
}

/** The new-Gift shortcut was dismissed: no further prompts. */
export async function dismissUsageShortcut(locationId, { canEdit = false } = {}) {
  if (!canEdit) throw fail('forbidden', 'Only owners and managers can change business preferences.', 403);
  const { error } = await supabaseAdmin.from('locations').update({ usage_shortcut_dismissed_at: new Date().toISOString() }).eq('id', locationId).is('usage_shortcut_dismissed_at', null);
  if (error) throw error;
  return getUsageDefaults(locationId, { canEdit });
}

/**
 * Initial values for a NEW Gift draft (V2.6 page 3), same rules for standard and assisted creation:
 *   confirmed defaults -> copied, not provisional; otherwise the first Gift's explicit choices -> provisional (review before publishing);
 *   nothing reliable -> empty (a deliberate choice is required). Existing drafts / Gifts never get defaults reapplied.
 */
export async function prefillForNewGift(locationId) {
  const loc = await loadLocation(locationId);
  if (loc.usage_defaults_status === 'confirmed' && loc.usage_defaults) {
    const d = presentDefaults(loc.usage_defaults);
    if (d.methods.length) return { source: 'defaults', provisional: false, ...d };
  }
  const first = await firstGiftChoices(loc);
  if (first) return { source: 'first_gift', provisional: true, methods: first.methods, contact: first.contact, instructions_nl: first.instructions_nl, instructions_en: first.instructions_en };
  return { source: 'none', provisional: false, methods: [], contact: null, instructions_nl: null, instructions_en: null };
}

// ─── Customer view ──────────────────────────────────────────────────────────

/**
 * What the customer screens need for "Zo gebruik je jouw Gift" (Gift details, Reveal, Mijn Gifts): the Gift's own methods + rules, the
 * business's public contact, and the online links (HTTPS only; Afhalen alone never gets the table link). `methods` empty = legacy Gift,
 * the app falls back to the business-wide options it already shows. Never includes a login address or anything personal.
 */
export function buildUsageGuide(gift, location) {
  const methods = normalizeMethods(gift?.usage_options);
  const contact = methods.length ? normalizeContact(methods, gift?.usage_contact, { strict: false }) : null;
  const book = httpsOnly(location?.book_link);
  const order = httpsOnly(location?.order_link);
  const declaredValid = !!location?.external_link_declared_at && location?.external_link_declared_for === declarationFingerprint(location);
  return {
    methods,
    contact_rules: contact, // null = not set (legacy: the app reads the saved terms)
    instructions_nl: clean(gift?.usage_instructions_nl),
    instructions_en: clean(gift?.usage_instructions_en),
    business_contact: publicContact(location),
    links: {
      book: methods.length === 1 && methods[0] === 'pickup' ? null : book, // pickup alone omits the table link; the saved link stays
      order,
      declared: declaredValid,
    },
  };
}

/** Location columns buildUsageGuide reads (for callers that select a location). Tolerate migration 271 not applied via usageGuideFor. */
export const USAGE_GUIDE_LOCATION_COLUMNS = 'id, contact, book_link, order_link, usage_contact_channel, usage_defaults, external_link_declared_at, external_link_declared_for';

/** Loads what buildUsageGuide needs for one Gift; null-safe before migration 271. */
export async function usageGuideFor(giftId, locationId) {
  const [g, l] = await Promise.all([
    supabaseAdmin.from('gifts').select('id, usage_options, usage_contact, usage_instructions_nl, usage_instructions_en').eq('id', giftId).maybeSingle(),
    supabaseAdmin.from('locations').select(USAGE_GUIDE_LOCATION_COLUMNS).eq('id', locationId).maybeSingle(),
  ]);
  if (missingColumn(g.error) || missingColumn(l.error)) {
    const [g2, l2] = await Promise.all([
      supabaseAdmin.from('gifts').select('id, usage_options').eq('id', giftId).maybeSingle(),
      supabaseAdmin.from('locations').select('id, contact, book_link, order_link').eq('id', locationId).maybeSingle(),
    ]);
    return buildUsageGuide(await withBusinessMethods(g2.data, locationId), l2.data);
  }
  if (g.error) throw g.error;
  if (l.error) throw l.error;
  return buildUsageGuide(await withBusinessMethods(g.data, locationId), l.data);
}

/** A Gift without its own methods (older Gift) uses the business's Uitvoering options, the same fallback the Gift page shows. */
async function withBusinessMethods(gift, locationId) {
  if (!gift || normalizeMethods(gift.usage_options).length) return gift;
  const business = await getBusinessUsageOptions(locationId).catch(() => null);
  return business?.length ? { ...gift, usage_options: business } : gift;
}

/** The usage guide of a purchased Gift instance (Reveal, Mijn Gifts); null when it cannot be read. Never blocks the caller. */
export async function usageGuideForInstance(instanceId) {
  try {
    const { data, error } = await supabaseAdmin.from('gift_instances').select('gift_id, location_id').eq('id', instanceId).maybeSingle();
    if (error || !data?.gift_id || !data?.location_id) return null;
    return await usageGuideFor(data.gift_id, data.location_id);
  } catch (e) {
    console.error('[usageContact] usage guide unavailable:', e.message);
    return null;
  }
}
