/**
 * Zaakvoorkeuren (client answer 10, 19 Nov 2026; approved list + groups in the 20 Nov handoff, section 03; migration 235).
 *
 * 19 business-wide preferences in five groups, reusing the existing Give option identifiers (give3_options). The choice is stored per
 * location (location_give_options) and shown to the business and to Admin. It never switches on fulfilment options for individual Gifts:
 * existing pickup / delivery / on-site settings remain authoritative.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';

/** The approved layout: group key -> [kind, key] of each existing option, in the approved order. */
export const BUSINESS_PREFERENCE_GROUPS = Object.freeze([
  { key: 'location', label_nl: 'Locatie & kenmerken', label_en: 'Location & Features', options: [['accessibility', 'wheelchair'], ['environment', 'water'], ['environment', 'beach'], ['environment', 'city_centre'], ['facility', 'terrace']] },
  { key: 'setting', label_nl: 'Omgeving', label_en: 'Setting', options: [['environment', 'nature'], ['environment', 'indoors'], ['environment', 'outdoors']] },
  { key: 'accessibility', label_nl: 'Toegankelijkheid', label_en: 'Accessibility', options: [['accessibility', 'accessible_toilet'], ['accessibility', 'low_sensory'], ['accessibility', 'visually_impaired']] },
  { key: 'amenities', label_nl: 'Voorzieningen', label_en: 'Amenities', options: [['facility', 'parking'], ['facility', 'child_friendly'], ['facility', 'private_room'], ['facility', 'groups']] },
  { key: 'fulfilment', label_nl: 'Uitvoering', label_en: 'Fulfilment Options', options: [['service', 'on_site'], ['service', 'pickup'], ['service', 'delivery'], ['service', 'at_home']] },
]);
const ALL = BUSINESS_PREFERENCE_GROUPS.flatMap((g) => g.options);
const idOf = (kind, key) => `${kind}.${key}`;
const missingTable = (error) => !!error && (error.code === '42P01' || error.code === 'PGRST205' || /location_give_options/.test(error.message ?? ''));
const fail = (status, code, message) => Object.assign(new Error(message ?? code), { status, code });

async function loadOptions() {
  const kinds = [...new Set(ALL.map(([k]) => k))];
  const { data, error } = await supabaseAdmin.from('give3_options').select('id, kind, key, label_nl, label_en, active').in('kind', kinds);
  if (error) throw error;
  const byId = new Map((data ?? []).map((o) => [idOf(o.kind, o.key), o]));
  return byId;
}

/** The five groups with each option's labels and whether this location chose it. `available: false` until migration 235 is applied. */
export async function getBusinessPreferences(locationId) {
  const byKey = await loadOptions();
  let selected = new Set();
  let available = true;
  const { data, error } = await supabaseAdmin.from('location_give_options').select('option_id').eq('location_id', locationId);
  if (missingTable(error)) available = false;
  else if (error) throw error;
  else selected = new Set((data ?? []).map((r) => r.option_id));
  const groups = BUSINESS_PREFERENCE_GROUPS.map((g) => {
    const options = g.options.map(([kind, key]) => byKey.get(idOf(kind, key))).filter((o) => o && o.active !== false)
      .map((o) => ({ key: idOf(o.kind, o.key), label_nl: o.label_nl, label_en: o.label_en, selected: selected.has(o.id) }));
    return { key: g.key, label_nl: g.label_nl, label_en: g.label_en, options, selected_count: options.filter((o) => o.selected).length, total: options.length };
  });
  return { available, groups };
}

/** Replaces this location's choice with exactly `keys` ("kind.key"); unknown keys are refused, nothing is saved partially. */
export async function saveBusinessPreferences(locationId, keys, actorId = null) {
  if (!Array.isArray(keys)) throw fail(400, 'invalid_preferences', 'preferences must be a list');
  const wanted = [...new Set(keys.map(String))];
  const allowed = new Set(ALL.map(([k, v]) => idOf(k, v)));
  const unknown = wanted.filter((k) => !allowed.has(k));
  if (unknown.length) throw fail(400, 'unknown_preference', `Unknown preference: ${unknown.join(', ')}`);
  const byKey = await loadOptions();
  const ids = wanted.map((k) => byKey.get(k)?.id).filter(Boolean);
  if (ids.length !== wanted.length) throw fail(400, 'unknown_preference', 'A preference is not available.');

  const { data: current, error: readErr } = await supabaseAdmin.from('location_give_options').select('option_id').eq('location_id', locationId);
  if (missingTable(readErr)) throw fail(503, 'preferences_unavailable', 'Business preferences are not available yet.');
  if (readErr) throw readErr;
  const have = new Set((current ?? []).map((r) => r.option_id));
  const add = ids.filter((id) => !have.has(id));
  const remove = [...have].filter((id) => !ids.includes(id));
  if (remove.length) {
    const { error } = await supabaseAdmin.from('location_give_options').delete().eq('location_id', locationId).in('option_id', remove);
    if (error) throw error;
  }
  if (add.length) {
    const { error } = await supabaseAdmin.from('location_give_options').insert(add.map((option_id) => ({ location_id: locationId, option_id, created_by: actorId })));
    if (error && error.code !== '23505') throw error; // a concurrent save added it already
  }
  return getBusinessPreferences(locationId);
}

/**
 * #34 / #40 (24 Nov 2026): the usage options this business offers ("Uitvoering": on_site | pickup | delivery | at_home), from its own
 * Business Preferences. A Gift may only use these. null = preferences not available (migration 235 missing): no restriction then.
 */
export const USAGE_OPTIONS = Object.freeze(['on_site', 'pickup', 'delivery', 'at_home']);
export async function getBusinessUsageOptions(locationId) {
  const byKey = await loadOptions();
  const { data, error } = await supabaseAdmin.from('location_give_options').select('option_id').eq('location_id', locationId);
  if (missingTable(error)) return null;
  if (error) throw error;
  const chosen = new Set((data ?? []).map((r) => r.option_id));
  return USAGE_OPTIONS.filter((key) => { const o = byKey.get(idOf('service', key)); return o && chosen.has(o.id); });
}
