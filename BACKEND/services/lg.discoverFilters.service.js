/**
 * Ontdek filters (brief 1 Dec 2026, #7): per-category subcategory choices, usage options and test-data hiding for
 * GET /api/lg/gifts and GET /api/lg/places. Used by lg.public.service.js:fetchDiscoverableGiftRows.
 *
 * Subcategories work PER selected main category (categories are independent):
 *   - a category with included subcategories keeps only Gifts in those subcategories ("Delicatessen" under Winkels);
 *   - a category with excluded subcategories keeps every Gift except those ("all experiences except Workshops"; a Gift without a
 *     subcategory stays);
 *   - a category with neither keeps all its Gifts.
 * A Gift in several selected categories is kept when any of them accepts it. Without any category the old behaviour stays: the
 * included subcategories filter globally, excluded ones are removed globally.
 *
 * Usage options ("Waar te gebruiken"): the same effective modes the Gift page shows: the Gift's own usage_options, else the
 * business's Business Preferences fulfilment options, else the business-wide service_location (nothing set = in the business),
 * plus Delivery for an Offer Gift whose Home Delivery is on sale. A Gift matches when it offers ANY chosen mode.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { isDeliveryOnSale } from './lg.homeDelivery.service.js';

export const USAGE_FILTER_OPTIONS = Object.freeze(['on_site', 'pickup', 'delivery', 'at_home']);

const SMOKE_RE = /\[SMOKE TEST\]/i;
/** Test records (titles / business names tagged "[SMOKE TEST]") never show in customer lists. LG_SHOW_SMOKE_TEST=1 shows them (test runs). */
export function isSmokeTestGift(gift) {
  if (process.env.LG_SHOW_SMOKE_TEST === '1') return false;
  return SMOKE_RE.test(gift?.title_nl ?? '') || SMOKE_RE.test(gift?.title_en ?? '') || SMOKE_RE.test(gift?.location?.name ?? '');
}

/**
 * Builds the per-category rule from the flat include / exclude lists.
 * @param {string[]} categorySlugs   the selected categories as main_categories slugs
 * @param {Map<string,string>} parentSlugOf  category_labels.id -> main category slug
 * @returns {Map<string, {include: Set<string>, exclude: Set<string>}>}
 */
export function buildSubcategoryRules(categorySlugs, parentSlugOf, include = [], exclude = []) {
  const rules = new Map(categorySlugs.map((s) => [s, { include: new Set(), exclude: new Set() }]));
  for (const id of include) { const r = rules.get(parentSlugOf.get(id)); if (r) r.include.add(id); }
  for (const id of exclude) { const r = rules.get(parentSlugOf.get(id)); if (r) r.exclude.add(id); }
  return rules;
}

/** Whether one Gift passes the per-category rules. `giftSlugs` = the selected categories this Gift carries. */
export function giftPassesSubcategoryRules(gift, giftSlugs, rules) {
  for (const slug of giftSlugs) {
    const rule = rules.get(slug);
    if (!rule) continue;
    if (rule.include.size) { if (rule.include.has(gift.category_label_id)) return true; continue; }
    if (rule.exclude.size && rule.exclude.has(gift.category_label_id)) continue;
    return true;
  }
  return false;
}

/** category_labels.id -> main category slug, for the given label ids (active main categories only, via slugById). */
export async function loadSubcategoryParents(ids, slugById) {
  const out = new Map();
  if (!ids.length) return out;
  const { data, error } = await supabaseAdmin.from('category_labels').select('id, main_category_id').in('id', ids);
  if (error) throw error;
  for (const l of data ?? []) { const slug = slugById.get(l.main_category_id); if (slug) out.set(l.id, slug); }
  return out;
}

/** The effective usage modes of one Gift (same order of sources as the Gift page). */
export function effectiveUsageModes({ giftUsage, businessUsage, serviceLocation, deliveryOnSale }) {
  const own = Array.isArray(giftUsage) && giftUsage.length ? giftUsage : null;
  const biz = Array.isArray(businessUsage) && businessUsage.length ? businessUsage : null;
  const sl = Array.isArray(serviceLocation) ? serviceLocation : [];
  const inherited = biz ?? [...(!sl.length || sl.includes('at_business') ? ['on_site'] : []), ...(sl.includes('at_home') ? ['at_home'] : [])];
  const modes = new Set([...(own ?? inherited), ...(deliveryOnSale ? ['delivery'] : [])]);
  if (!modes.size) modes.add('on_site');
  return modes;
}

const IN_CHUNK = 150;
const chunks = (arr) => { const out = []; for (let i = 0; i < arr.length; i += IN_CHUNK) out.push(arr.slice(i, i + IN_CHUNK)); return out; };
const missing = (error) => !!error && (error.code === '42P01' || error.code === 'PGRST205' || error.code === '42703');

async function selectIn(table, columns, column, ids) {
  const out = [];
  for (const part of chunks(ids)) {
    const { data, error } = await supabaseAdmin.from(table).select(columns).in(column, part);
    if (missing(error)) return null;
    if (error) throw error;
    out.push(...(data ?? []));
  }
  return out;
}

/** Keeps the rows (Discover gift rows with `location.id`) that offer at least one of `usage`. */
export async function filterRowsByUsage(rows, usage) {
  const wanted = (usage ?? []).filter((u) => USAGE_FILTER_OPTIONS.includes(u));
  if (!wanted.length || !rows.length) return rows;
  const giftIds = rows.map((g) => g.id);
  const locationIds = [...new Set(rows.map((g) => g.location?.id).filter(Boolean))];

  const giftData = (await selectIn('gifts', 'id, type, location_id, usage_options, delivery_enabled', 'id', giftIds))
    ?? (await selectIn('gifts', 'id, type, location_id, usage_options', 'id', giftIds)) ?? [];
  const locData = (await selectIn('locations', 'id, service_location', 'id', locationIds)) ?? [];
  const settings = (await selectIn('lg_delivery_settings', 'location_id, enabled, pc4_areas', 'location_id', locationIds)) ?? [];
  const chosen = (await selectIn('location_give_options', 'location_id, option_id', 'location_id', locationIds)) ?? [];
  let serviceKeyById = new Map();
  if (chosen.length) {
    const { data, error } = await supabaseAdmin.from('give3_options').select('id, key').eq('kind', 'service');
    if (error && !missing(error)) throw error;
    serviceKeyById = new Map((data ?? []).map((o) => [o.id, o.key]));
  }

  const giftById = new Map(giftData.map((g) => [g.id, g]));
  const slById = new Map(locData.map((l) => [l.id, l.service_location]));
  const settingsByLoc = new Map(settings.map((s) => [s.location_id, s]));
  const bizUsage = new Map();
  for (const c of chosen) {
    const key = serviceKeyById.get(c.option_id);
    if (!key || !USAGE_FILTER_OPTIONS.includes(key)) continue;
    if (!bizUsage.has(c.location_id)) bizUsage.set(c.location_id, []);
    bizUsage.get(c.location_id).push(key);
  }

  return rows.filter((row) => {
    const g = giftById.get(row.id) ?? {};
    const locId = row.location?.id ?? g.location_id;
    const modes = effectiveUsageModes({
      giftUsage: g.usage_options,
      businessUsage: bizUsage.get(locId),
      serviceLocation: slById.get(locId),
      deliveryOnSale: isDeliveryOnSale({ type: g.type ?? row.type, delivery_enabled: g.delivery_enabled }, settingsByLoc.get(locId)),
    });
    return wanted.some((u) => modes.has(u));
  });
}
