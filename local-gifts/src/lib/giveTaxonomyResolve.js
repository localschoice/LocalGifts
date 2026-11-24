/**
 * Shared taxonomy id -> system_key resolver, used by `hooks/useGive.js`'s
 * result-params builders (`buildGiveResultsParams`/
 * `buildGiveResultsByCategoryParams`) to turn `giveStore`'s uuid-based
 * `category`/`occasion`/`preferences` fields into the human-legible
 * `system_key`s `GET /api/lg/give/results`/`results-by-category` expect.
 *
 * The reverse direction (`idForSystemKey`, key->id) and its only caller
 * (`useGiveUrlSync.js`, shared-URL hydration) were removed with the UXUI
 * pack §3 rebuild — the new 5-step wizard is store-driven, not
 * query-string-driven, and that hook had no reachable caller left once
 * the old flat `GiveResultsScreen.jsx` (its only real caller) was replaced.
 */

/** uuid -> system_key. Returns undefined if `id` is null/not found. */
export function systemKeyForTaxonomyId(taxonomy, id) {
  if (!id || !taxonomy) return undefined;
  for (const category of taxonomy.categories ?? []) {
    if (category.id === id) return category.system_key;
    const preference = (category.preferences ?? []).find((p) => p.id === id);
    if (preference) return preference.system_key;
  }
  const occasion = (taxonomy.occasions ?? []).find((o) => o.id === id);
  return occasion?.system_key;
}
