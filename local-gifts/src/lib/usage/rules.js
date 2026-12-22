/**
 * Gebruik & Contact V2.6 + Usage Selection Addendum: the ONE set of rules behind "Zo gebruik je jouw Gift" (Gift details, Reveal,
 * Mijn Gifts) and every "Zo ziet de klant het" preview (Zaakvoorkeuren, Home card, Gift Maker, Admin assisted onboarding).
 * Mirrors BACKEND/services/usageContact.service.js. A call, link or method choice never reserves, orders, notifies or redeems anything.
 */
import { directionsUrl } from '@/lib/googleMaps';
import { reservationStatus } from '@/lib/offerDetails';

export const USAGE_METHODS = ['on_site', 'pickup', 'delivery', 'at_home'];
/** Methods that carry "Is vooraf contact nodig?"; the others always use direct contact. */
export const CONTACT_METHODS = ['on_site', 'pickup'];
export const DIRECT_METHODS = ['delivery', 'at_home'];
export const CONTACT_RULES = ['none', 'recommended', 'required'];

export const normalizeMethods = (raw) => (Array.isArray(raw) ? USAGE_METHODS.filter((m) => raw.includes(m)) : []);
export const contactMethodsOf = (methods) => CONTACT_METHODS.filter((m) => methods.includes(m));

/** Only the rules of selected In de zaak / Afhalen (the "only send selected methods" rule); null when none applies. */
export function contactFor(methods, rules) {
  const out = {};
  for (const m of contactMethodsOf(methods)) if (rules?.[m]) out[m] = rules[m];
  return Object.keys(out).length ? out : null;
}

/** Is every needed contact rule answered? */
export function contactComplete(methods, rules) {
  return contactMethodsOf(methods).every((m) => CONTACT_RULES.includes(rules?.[m]));
}

/** The answer shared by both methods, or null when they differ / are unanswered. */
export function sharedRule(methods, rules) {
  const vals = contactMethodsOf(methods).map((m) => rules?.[m] ?? null);
  return vals.length && vals.every((v) => v === vals[0]) ? vals[0] : null;
}

/**
 * The guide the customer screens render. `guide` = the API's `usage_guide`; `gift` = the Gift detail (legacy fallback: a Gift without
 * its own V2.6 rules reads its saved reservation terms, so existing reservation data keeps working — client answer 2).
 */
export function resolveGuide(guide, gift = null) {
  let methods = normalizeMethods(guide?.methods);
  if (!methods.length) methods = normalizeMethods(gift?.usage_options);
  if (!methods.length) methods = normalizeMethods(gift?.business_usage_options);
  if (!methods.length) methods = ['on_site'];
  let rules = guide?.contact_rules ?? null;
  if (!rules) {
    const legacy = reservationStatus(gift?.offer_conditions_nl ?? gift?.gift?.offer_conditions_nl, gift?.offer_conditions_en ?? gift?.gift?.offer_conditions_en).status;
    rules = Object.fromEntries(contactMethodsOf(methods).map((m) => [m, legacy === 'required' ? 'required' : 'none']));
  }
  return {
    methods,
    rules,
    instructions_nl: guide?.instructions_nl ?? null,
    instructions_en: guide?.instructions_en ?? null,
    contact: guide?.business_contact ?? null,
    links: guide?.links ?? { book: null, order: null, declared: false },
  };
}

/**
 * The directions target of a location payload (Gift detail / Reveal / Mijn Gifts): coordinates ({lat,lng} or GeoJSON [lng,lat]) and/or
 * the address, the linked Google listing when present; without either, the business name + city (a Maps search, never invented data).
 */
export function usageLocation(loc) {
  if (!loc) return null;
  const c = loc.coordinates;
  const arr = Array.isArray(c) ? c : Array.isArray(c?.coordinates) ? c.coordinates : null;
  const lat = c?.lat ?? (arr ? arr[1] : null);
  const lng = c?.lng ?? (arr ? arr[0] : null);
  const hasPoint = Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) && lat != null && lng != null && !(Number(lat) === 0 && Number(lng) === 0);
  const city = loc.city?.name ?? null;
  const address = (typeof loc.address === 'string' && loc.address.trim()) || [loc.name, city].filter(Boolean).join(', ') || null;
  if (!hasPoint && !address) return null;
  return { lat: hasPoint ? Number(lat) : null, lng: hasPoint ? Number(lng) : null, address, placeId: loc.google_place_id ?? null };
}

const tel = (p) => `tel:${String(p).replace(/[^\d+]/g, '')}`;
const mail = (e) => `mailto:${e}`;

/** The business's channel for an action: preferred first, the other one as fallback. */
function channel(contact) {
  if (!contact) return null;
  const order = contact.preferred === 'email' ? ['email', 'phone'] : ['phone', 'email'];
  for (const c of order) if (contact[c]) return { kind: c, href: c === 'phone' ? tel(contact[c]) : mail(contact[c]) };
  return null;
}

/**
 * What the block shows for ONE method: heading, lines, one primary action, up to two secondary links, and the external-link card.
 * @param {object} g resolveGuide() result
 * @param {string} method
 * @param {object} opts { t (usageCopy), locale, location ({lat,lng,address,placeId} for directions), before (pre-purchase) }
 */
export function methodView(g, method, { t, locale = 'nl', location = null, before = false } = {}) {
  const rule = CONTACT_METHODS.includes(method) ? (g.rules?.[method] ?? 'none') : null;
  const ch = channel(g.contact);
  const dir = DIRECT_METHODS.includes(method) ? null : (location ? directionsUrl(location) : null);
  const contactLabel = (callKey, mailKey) => (ch?.kind === 'email' ? t(mailKey) : t(callKey));
  const lines = [];
  let heading = null;
  let primary = null;
  const secondary = [];

  if (DIRECT_METHODS.includes(method)) {
    heading = t(`us.head.${method}`);
    lines.push(t(`us.body.${method}`));
    if (before) lines.push(t('us.body.beforeDirect'));
    if (ch) primary = { label: t('us.act.contact'), href: ch.href, kind: 'contact' };
  } else if (rule === 'required') {
    heading = t(`us.head.required.${method}`);
    lines.push(t(`us.body.required.${method}`));
    lines.push(t('us.notReservation'));
    if (ch) primary = { label: method === 'pickup' ? contactLabel('us.act.callOrder', 'us.act.mailOrder') : contactLabel('us.act.callBook', 'us.act.mailBook'), href: ch.href, kind: 'contact' };
  } else if (rule === 'recommended') {
    heading = t('us.head.recommended');
    lines.push(t('us.availability'));
    if (ch) primary = { label: contactLabel('us.act.callAvailability', 'us.act.mailAvailability'), href: ch.href, kind: 'contact' };
  } else {
    lines.push(t('us.availability'));
    if (dir) primary = { label: t('us.act.directions'), href: dir, kind: 'directions' };
    if (ch) secondary.push({ label: ch.kind === 'email' ? t('us.act.mail') : t('us.act.call'), href: ch.href, kind: 'contact' });
  }
  if (dir && primary?.kind !== 'directions') secondary.unshift({ label: t('us.act.directions'), href: dir, kind: 'directions' });
  // No public phone / email: say so wherever the method needs contact (required / recommended / Bezorgen / Aan huis), and also for
  // "no contact needed" when there is not even an address for directions. Never imply that silence confirms availability.
  if (!ch && (rule !== 'none' || !dir)) lines.push(t('us.noContact'));

  // Online link (booking for In de zaak / Aan huis, ordering for Afhalen / Bezorgen); pickup alone never gets the table link (server).
  const linkHref = method === 'pickup' || method === 'delivery' ? g.links?.order : g.links?.book;
  // The pay-again warning and direct contact always go together (V2.6 page 5): without a public channel the link is not offered.
  const external = linkHref && ch ? { href: linkHref, title: t('us.ext.title'), warning: t('us.ext.warning'), label: t('us.act.website'), contact: ch ? { label: t('us.act.contact'), href: ch.href } : null } : null;

  const instructions = (locale === 'en' ? g.instructions_en || g.instructions_nl : g.instructions_nl || g.instructions_en) || null;
  return { method, rule, heading, lines, instructions, primary, secondary: secondary.slice(0, 2), external };
}

/**
 * The business-side preview ("Zo ziet de klant het") from unsaved choices: method labels, the customer heading and the action label,
 * via the same methodView rules (actions inactive).
 */
export function previewFromChoices({ methods, rules, contact = null, instructions_nl = null, instructions_en = null, links = null }, { t, locale = 'nl' }) {
  const ms = normalizeMethods(methods);
  const g = { methods: ms, rules: rules ?? {}, contact: contact ?? { phone: '000', preferred: 'phone' }, instructions_nl, instructions_en, links: links ?? {} };
  const views = ms.map((m) => methodView(g, m, { t, locale, location: { address: 'preview' } }));
  return { label: ms.map((m) => t(`us.method.${m}`)).join(' · '), views };
}
