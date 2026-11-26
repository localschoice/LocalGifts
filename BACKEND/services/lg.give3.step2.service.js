/**
 * services/lg.give3.step2.service.js - Give 1.0 Step 2 "Specifieke voorkeuren" filters + live counts (06 Nov Give brief sections 04/05/07,
 * counts rule of 10 Nov 2026). The SAME rules feed the results (lg.give3.service.js matchGive3) and the counts, so a count is always the
 * number of distinct Gifts the results would really draw from.
 *
 * Every option is an Admin-managed give3_options row (stable key); a Gift carries what Admin confirmed (gift_give_options, cuisines in
 * give3_gift_cuisines). Unknown = no row = never passes an active filter.
 * Dimension rules (DIMENSIONS): options inside one dimension are alternatives (OR) or cumulative hard requirements (AND); dimensions
 * combine with AND; Gift Type is single-select. Nothing selected in a dimension = no filter.
 * "Met wie?" (kind who) is no consumer filter any more (client 26 Nov 2026): it is not a dimension, so a who choice can never restrict
 * results or counts. The Admin-confirmed who options on Gifts stay (Together interest, #67 badges, Admin / Gift Maker).
 */
export const DIMENSIONS = {
  offer: { kind: 'offer', mode: 'or' },
  cuisine: { kind: 'cuisine', mode: 'or' },
  diet: { kind: 'diet', mode: 'and' }, // verified per Gift: a business-wide claim never certifies every Gift
  environment: { kind: 'environment', mode: 'or' },
  accessibility: { kind: 'accessibility', mode: 'and' }, // cumulative, strict
  facility: { kind: 'facility', mode: 'or' },
  service: { kind: 'service', mode: 'or' },
};
export const DIMENSION_KEYS = Object.keys(DIMENSIONS);
export const GIFT_TYPES = ['value', 'offer'];

const asSet = (v) => (v instanceof Set ? v : new Set(v ?? []));
const tag = (kind, key) => `${kind}:${key}`;

/** Empty Step 2 selection. */
export const emptyStep2 = () => ({ ...Object.fromEntries(DIMENSION_KEYS.map((d) => [d, new Set()])), giftType: null });

/** Does the Gift pass one dimension? `gift.optionTags` = Set of "kind:key" Admin confirmed (cuisines included). */
export function passesDimension(gift, dim, selected) {
  const wanted = asSet(selected);
  if (!wanted.size) return true;
  const { kind, mode } = DIMENSIONS[dim];
  const have = asSet(gift.optionTags);
  const hits = [...wanted].filter((k) => have.has(tag(kind, k))).length;
  return mode === 'and' ? hits === wanted.size : hits > 0;
}

/** All Step 2 filters for one Gift. */
export function passesStep2(gift, step2) {
  if (!step2) return true;
  if (step2.giftType && gift.gift_type !== step2.giftType) return false;
  return DIMENSION_KEYS.every((d) => passesDimension(gift, d, step2[d]));
}

/** The selection a count is projected on: for an option that is not selected yet, the selection "if the customer taps it". */
export function projectSelection(step2, dim, key) {
  const next = { ...step2, [dim]: new Set(step2[dim] ?? []) };
  next[dim].add(key); // OR: the alternative joins (pool can grow); AND: one more requirement (pool can shrink); selected: unchanged
  return next;
}
export function projectGiftType(step2, giftType) {
  return { ...step2, giftType }; // single-select: replaces the current choice
}

/**
 * Live counts for every option. `poolIds(step2)` returns the ids the results would draw from for a selection (the caller wraps matchGive3,
 * so budget, location, occasion, interests and hard eligibility are identical to Give results). Distinct Gift ids only.
 * @returns {{ [dim]: { [key]: number }, gift_type: { value: number, offer: number } }}
 */
export function computeStep2Counts(step2, optionKeysByDim, poolIds) {
  const cache = new Map();
  const countFor = (sel) => {
    const sig = JSON.stringify([sel.giftType, ...DIMENSION_KEYS.map((d) => [...(sel[d] ?? [])].sort())]);
    if (!cache.has(sig)) cache.set(sig, new Set(poolIds(sel)).size);
    return cache.get(sig);
  };
  const out = {};
  for (const dim of DIMENSION_KEYS) {
    out[dim] = {};
    for (const key of optionKeysByDim[dim] ?? []) out[dim][key] = countFor(projectSelection(step2, dim, key));
  }
  out.gift_type = Object.fromEntries(GIFT_TYPES.map((t) => [t, countFor(projectGiftType(step2, t))]));
  return out;
}
