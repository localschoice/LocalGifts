/**
 * Give 1.0 Step 2 "Specifieke voorkeuren" - pure rules (06 Nov Give brief sections 03-06). Mirrors the backend dimension rules
 * (BACKEND/services/lg.give3.step2.service.js); the backend is the authority for matching and counts.
 *
 *  - Aanbod shows only the A-D groups the chosen main interests point to (taxonomy.step2.interest_offer_groups); Everything = all four.
 *  - Cuisines and diet live under Eten & drinken (group A) and only show when A is visible.
 *  - "Laat ze zelf kiezen" (interest key `value`) forces Gift Credit: Surprise cannot be active at the same time.
 *  - Never keep an invisible restrictive filter: effectiveStep2() drops what is not visible before anything is sent.
 *  - "Met wie?" (who) was removed from the consumer UI (client 26 Nov 2026): it is no dimension here, so a stale `who` choice from an
 *    older session is dropped (sanitizeStep2) and never sent.
 */
export const STEP2_DIMENSIONS = ['offer', 'cuisine', 'diet', 'environment', 'accessibility', 'facility', 'service'];
export const STEP2_PARAM = { offer: 'offers', cuisine: 'cuisines', diet: 'diets', environment: 'environment', accessibility: 'accessibility', facility: 'facilities', service: 'services' };
export const LET_THEM_CHOOSE_KEY = 'value';
export const FOOD_GROUP_KEY = 'A';

export const INITIAL_STEP2 = { offer: [], cuisine: [], diet: [], environment: [], accessibility: [], facility: [], service: [] };

/** Only the known dimensions, each an array of keys (drops a stale `who` or anything else unknown from a saved session). */
export function sanitizeStep2(step2) {
  return Object.fromEntries(STEP2_DIMENSIONS.map((d) => [d, Array.isArray(step2?.[d]) ? [...step2[d]] : []]));
}

/** The offer groups the chosen main interests make relevant (in the taxonomy's A-D order). */
export function visibleOfferGroups(step2Tax, preferenceKeys) {
  const groups = step2Tax?.offer_groups ?? [];
  const keys = preferenceKeys ?? [];
  if (!keys.length) return groups;
  const map = step2Tax?.interest_offer_groups ?? {};
  const wanted = new Set(keys.flatMap((k) => map[k] ?? groups.map((g) => g.key)));
  return groups.filter((g) => wanted.has(g.key));
}

export const isFoodVisible = (step2Tax, preferenceKeys) => visibleOfferGroups(step2Tax, preferenceKeys).some((g) => g.key === FOOD_GROUP_KEY);
export const letThemChoose = (preferenceKeys) => (preferenceKeys ?? []).includes(LET_THEM_CHOOSE_KEY);

/** The selection actually in force: only visible options; Let Them Choose forces Gift Credit. */
export function effectiveStep2(step2, giftType, step2Tax, preferenceKeys) {
  const s0 = step2 ?? INITIAL_STEP2;
  // Without the taxonomy (e.g. building request params) the stored selection is used as-is: the screen prunes it (pruneStep2) whenever
  // the visible groups change, so it never holds a hidden option.
  if (!step2Tax) {
    return { selection: Object.fromEntries(STEP2_DIMENSIONS.map((d) => [d, [...(s0[d] ?? [])]])), giftType: letThemChoose(preferenceKeys) ? 'value' : giftType ?? null };
  }
  const groups = visibleOfferGroups(step2Tax, preferenceKeys);
  const visibleOffers = new Set(groups.flatMap((g) => g.offers.map((o) => o.key)));
  const food = groups.some((g) => g.key === FOOD_GROUP_KEY);
  const s = step2 ?? INITIAL_STEP2;
  return {
    selection: {
      ...Object.fromEntries(STEP2_DIMENSIONS.map((d) => [d, [...(s[d] ?? [])]])),
      offer: (s.offer ?? []).filter((k) => visibleOffers.has(k)),
      cuisine: food ? [...(s.cuisine ?? [])] : [],
      diet: food ? [...(s.diet ?? [])] : [],
    },
    giftType: letThemChoose(preferenceKeys) ? 'value' : giftType ?? null,
  };
}

/** Query params for match3 / counts3. Empty dimensions are omitted. */
export function step2Params(step2, giftType, step2Tax, preferenceKeys) {
  const { selection, giftType: gt } = effectiveStep2(step2, giftType, step2Tax, preferenceKeys);
  const out = {};
  for (const d of STEP2_DIMENSIONS) if (selection[d].length) out[STEP2_PARAM[d]] = selection[d].join(',');
  if (gt) out.gift_type = gt;
  return out;
}

const toggle = (list, key) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]);
export function toggleStep2(step2, dim, key) {
  if (!STEP2_DIMENSIONS.includes(dim)) return sanitizeStep2(step2);
  return { ...sanitizeStep2(step2), [dim]: toggle(step2?.[dim] ?? [], key) };
}
/** "Alles / All" for one dimension: clears its specific choices. */
export function clearStep2(step2, dim) {
  if (!STEP2_DIMENSIONS.includes(dim)) return sanitizeStep2(step2);
  return { ...sanitizeStep2(step2), [dim]: [] };
}
