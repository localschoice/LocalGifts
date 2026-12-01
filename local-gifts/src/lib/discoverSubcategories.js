/**
 * Ontdek subcategory choices per category (brief 1 Dec 2026, #7). The store keeps two flat lists (discoverStore: `subcategories` =
 * included, `excludedSubcategories` = left out); per category only one of them is used:
 *   all      nothing chosen: the whole category (Ontdek shows "Alles")
 *   include  only the chosen subcategories (a chip picked on Ontdek, e.g. Delicatessen)
 *   exclude  everything except the unchecked ones (unchecking in the filter panel, e.g. all experiences except Workshops; a Gift
 *            without a subcategory stays, same rule as the backend, lg.discoverFilters.service.js)
 * `subIds` is the category's own active subcategory ids. Every function returns new { include, exclude } lists (or null = refused).
 */

export function groupState(subIds, include = [], exclude = []) {
  const inc = subIds.filter((id) => include.includes(id));
  if (inc.length) return { mode: 'include', checked: new Set(inc) };
  const exc = subIds.filter((id) => exclude.includes(id));
  if (exc.length) return { mode: 'exclude', checked: new Set(subIds.filter((id) => !exc.includes(id))) };
  return { mode: 'all', checked: new Set(subIds) };
}

function setGroup(subIds, include, exclude, mode, ids = []) {
  const strip = (arr) => arr.filter((id) => !subIds.includes(id));
  return {
    include: mode === 'include' ? [...strip(include), ...ids] : strip(include),
    exclude: mode === 'exclude' ? [...strip(exclude), ...ids] : strip(exclude),
  };
}

/** "Alles": the whole category again. */
export function selectAll(subIds, include, exclude) {
  return setGroup(subIds, include, exclude, 'all');
}

/** A chip on Ontdek. From "Alles" a chip narrows the category to that chip; otherwise it toggles; nothing / everything left = "Alles". */
export function tapChip(subIds, include, exclude, id) {
  const st = groupState(subIds, include, exclude);
  if (st.mode === 'all') return setGroup(subIds, include, exclude, 'include', [id]);
  const checked = new Set(st.checked);
  if (checked.has(id)) checked.delete(id); else checked.add(id);
  if (!checked.size || checked.size === subIds.length) return selectAll(subIds, include, exclude);
  if (st.mode === 'include') return setGroup(subIds, include, exclude, 'include', subIds.filter((x) => checked.has(x)));
  return setGroup(subIds, include, exclude, 'exclude', subIds.filter((x) => !checked.has(x)));
}

/** A checkbox in the filter panel. Unchecking from "all" leaves those out; the last checked one cannot be unchecked (returns null). */
export function toggleCheck(subIds, include, exclude, id) {
  const st = groupState(subIds, include, exclude);
  const checked = new Set(st.checked);
  if (checked.has(id)) checked.delete(id); else checked.add(id);
  if (!checked.size) return null;
  if (checked.size === subIds.length) return selectAll(subIds, include, exclude);
  if (st.mode === 'include') return setGroup(subIds, include, exclude, 'include', subIds.filter((x) => checked.has(x)));
  return setGroup(subIds, include, exclude, 'exclude', subIds.filter((x) => !checked.has(x)));
}
