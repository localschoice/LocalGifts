/**
 * services/lg.give3.taxonomy.service.js
 *
 * Give 2.0 + GMC R2 - the ACTIVE canonical taxonomy, loaded dynamically from the give3_* tables (migration 190). Nothing here (and
 * nothing in the customer app) hard-codes goals, subgoals, Wishes, occasions, relationships, participant options, refinements or
 * cuisines: Admin edits the data and it appears on the next load, no deployment needed.
 *
 * LocalGifts 1.0 adds moments[] { key, code, label_*, icon_key, is_self, wishes: { primary[], secondary[] } (Wish codes), occasion_keys[] } and
 *   preferences[] { key, code, label_*, icon_key, is_all } (migration 192).
 *
 * Output shape (adapt names to the final Give 3 API; Wish codes are four-character STRINGS):
 *   goals[]            { key, label_nl, label_en, icon_key, subgoals[] { key, label_nl, label_en, wishes: { primary[], additional[] } } }
 *                      primary/additional Wish = { code, label_nl, label_en, icon_key, category_code, default_top }
 *   wish_categories[]  { code, label_nl, label_en }   (the five Wish categories - NOT the four main Business categories)
 *   wishes[]           flat list of every active Wish
 *   relationships[], occasions[], participant_options[]
 *   refinement_groups[] { key, label_nl, label_en, values[] { key, ..., cuisines[]? } }   (cuisines only under Interesse -> Lekker eten)
 *   limits             { max_explicit_wishes: 5 }
 *   taxonomyVersion    max(updated_at) over every give3 table, so any Admin edit changes it (cache invalidation / stale sessions)
 * Only active rows are returned; a subgoal link is returned only when its Wish (and the Wish's category) is active too.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { GIVE3_MAX_EXPLICIT_WISHES, GIVE3_CUISINE_PARENT } from '../constants/give3Taxonomy.js';

const TABLES = ['give3_goals', 'give3_subgoals', 'give3_wish_categories', 'give3_wishes', 'give3_subgoal_wishes', 'give3_options'];
// LocalGifts 1.0 (migration 192): Moments + preference chips. Loaded separately and tolerated as empty while that migration has not been
// applied yet, so the existing journey keeps working in the meantime (only a MISSING table is tolerated, never another error).
const MOMENT_TABLES = ['give3_moments', 'give3_moment_wishes', 'give3_occasion_moments', 'give3_preferences'];
const isMissingTable = (error) => error && (error.code === '42P01' || error.code === 'PGRST205' || /does not exist|schema cache/i.test(error.message ?? ''));

const byOrder = (a, b) => (a.display_order ?? 0) - (b.display_order ?? 0) || String(a.key ?? a.code).localeCompare(String(b.key ?? b.code));
const label = (r) => ({ label_nl: r.label_nl, label_en: r.label_en });
const byOrder_ = (a, b) => (a.display_order ?? 0) - (b.display_order ?? 0) || String(a.code).localeCompare(String(b.code));

export async function getGive3Taxonomy() {
  const results = await Promise.all(TABLES.map((t) => supabaseAdmin.from(t).select('*')));
  for (const [i, res] of results.entries()) if (res.error) throw new Error(`${TABLES[i]}: ${res.error.message}`);
  const [goals, subgoals, categories, wishes, links, options] = results.map((r) => r.data ?? []);

  const momentResults = await Promise.all(MOMENT_TABLES.map((t) => supabaseAdmin.from(t).select('*')));
  for (const [i, res] of momentResults.entries()) if (res.error && !isMissingTable(res.error)) throw new Error(`${MOMENT_TABLES[i]}: ${res.error.message}`);
  const [moments, momentWishes, occasionMoments, preferences] = momentResults.map((r) => (r.error ? [] : r.data ?? []));
  // ONE MASTER 13 Nov (migration 223): Step 1 refinement chips per broad moment; empty until 223 is applied.
  const refRes = await supabaseAdmin.from('give3_moment_refinements').select('moment_id, occasion_option_id, position, active');
  if (refRes.error && !isMissingTable(refRes.error)) throw new Error(`give3_moment_refinements: ${refRes.error.message}`);
  const refinements = refRes.error ? [] : (refRes.data ?? []).filter((r) => r.active);

  const maxUpdated = Math.max(0, ...[...goals, ...subgoals, ...categories, ...wishes, ...links, ...options, ...moments, ...momentWishes, ...preferences].map((r) => Date.parse(r.updated_at) || 0));
  const taxonomyVersion = new Date(maxUpdated).toISOString();

  const activeCategories = new Map(categories.filter((c) => c.active).map((c) => [c.id, c]));
  const activeWishes = new Map(wishes.filter((w) => w.active && activeCategories.has(w.category_id)).map((w) => [w.id, w]));
  const toWish = (w, extra = {}) => ({ code: w.code, ...label(w), icon_key: w.icon_key ?? null, category_code: activeCategories.get(w.category_id).code, ...extra });

  const activeGoals = goals.filter((g) => g.active).sort(byOrder);
  const goalTree = activeGoals.map((g) => ({
    key: g.key, ...label(g), icon_key: g.icon_key ?? null,
    subgoals: subgoals.filter((s) => s.active && s.goal_id === g.id).sort(byOrder).map((s) => {
      const mine = links.filter((l) => l.active && l.subgoal_id === s.id && activeWishes.has(l.wish_id)).sort((a, b) => a.position - b.position);
      return {
        key: s.key, ...label(s), icon_key: s.icon_key ?? null,
        wishes: {
          primary: mine.filter((l) => l.kind === 'primary').map((l) => toWish(activeWishes.get(l.wish_id), { default_top: l.is_default_top })),
          additional: mine.filter((l) => l.kind === 'additional').map((l) => toWish(activeWishes.get(l.wish_id), { default_top: false })),
        },
      };
    }),
  }));

  const opt = (kind) => options.filter((o) => o.kind === kind && o.active).sort(byOrder);
  const plain = (o) => ({ key: o.key, ...label(o), icon_key: o.icon_key ?? null });
  const activeValues = options.filter((o) => o.kind === 'refine_value' && o.active);
  const cuisineParent = options.find((o) => o.kind === 'refine_value' && o.key === GIVE3_CUISINE_PARENT.value);
  const groups = opt('refine_group').map((g) => ({
    ...plain(g),
    values: activeValues.filter((v) => v.parent_id === g.id).sort(byOrder).map((v) => ({
      ...plain(v),
      ...(cuisineParent && v.id === cuisineParent.id ? { cuisines: opt('cuisine').filter((c) => c.parent_id === v.id).map(plain) } : {}),
    })),
  }));

  const wishCodeById = new Map([...activeWishes.values()].map((w) => [w.id, w.code]));
  const momentTree = moments.filter((m) => m.active).sort(byOrder_).map((m) => {
    const mine = momentWishes.filter((l) => l.active && l.moment_id === m.id && wishCodeById.has(l.wish_id)).sort((a, b) => a.position - b.position);
    const optionKeyById = new Map(options.filter((o) => o.kind === 'occasion').map((o) => [o.id, o.key]));
    const activeOccasionKeyById = new Map(options.filter((o) => o.kind === 'occasion' && o.active).map((o) => [o.id, o.key]));
    return {
      key: m.key, code: m.code, ...label(m), icon_key: m.icon_key ?? null, is_self: m.is_self === true,
      wishes: {
        primary: mine.filter((l) => l.kind === 'primary').map((l) => wishCodeById.get(l.wish_id)),
        secondary: mine.filter((l) => l.kind === 'secondary').map((l) => wishCodeById.get(l.wish_id)),
      },
      occasion_keys: occasionMoments.filter((o) => o.moment_id === m.id).map((o) => optionKeyById.get(o.occasion_option_id)).filter(Boolean),
      refinement_keys: refinements.filter((r) => r.moment_id === m.id).sort((a, b) => a.position - b.position).map((r) => activeOccasionKeyById.get(r.occasion_option_id)).filter(Boolean),
    };
  });
  const preferenceList = preferences.filter((p) => p.active).sort(byOrder_).map((p) => ({ key: p.key, code: p.code, ...label(p), icon_key: p.icon_key ?? null, is_all: p.is_all === true }));

  // Give 1.0 Step 2 (migration 218): Met wie?, Aanbod A-D with its placements, cuisines, diet, Locatie & kenmerken, and the central
  // main-interest -> offer-group mapping. Tolerated as empty while migration 218 is not applied (only a missing table).
  const step2Res = await Promise.all(['give3_offer_placements', 'give3_interest_offer_groups'].map((t) => supabaseAdmin.from(t).select('*')));
  for (const res of step2Res) if (res.error && !isMissingTable(res.error)) throw new Error(res.error.message);
  const [placements, interestGroups] = step2Res.map((r) => (r.error ? [] : r.data ?? []));
  const groupById = new Map(opt('offer_group').map((g) => [g.id, g]));
  const offerById = new Map(opt('offer').map((o) => [o.id, o]));
  const prefKeyById = new Map(preferences.map((p) => [p.id, p.key]));
  const step2 = {
    who: opt('who').map(plain),
    offer_groups: [...groupById.values()].map((g) => ({
      ...plain(g),
      offers: placements.filter((pl) => pl.group_id === g.id && offerById.has(pl.offer_id))
        .sort((a, b) => a.display_order - b.display_order)
        .map((pl) => plain(offerById.get(pl.offer_id))),
    })),
    cuisines: opt('cuisine').map(plain),
    diets: opt('diet').map(plain),
    // "In de natuur" is hidden in Give Step 2 only (client 24 Dec 2026, answer 6); it stays for Admin, Zaakvoorkeuren and the Store Page.
    environment: opt('environment').filter((o) => o.key !== 'nature').map(plain),
    accessibility: opt('accessibility').map(plain),
    facilities: opt('facility').map(plain),
    // service.on_site ("In de zaak", migration 235) exists for Zaakvoorkeuren only; it is not one of the approved Give Step 2 filters.
    services: opt('service').filter((o) => o.key !== 'on_site').map(plain),
    // interest key -> offer group keys (an interest with no row shows every group)
    interest_offer_groups: interestGroups.reduce((acc, r) => {
      const k = prefKeyById.get(r.interest_id); const g = groupById.get(r.group_id);
      if (k && g) (acc[k] ??= []).push(g.key);
      return acc;
    }, {}),
  };


  return {
    moments: momentTree,
    preferences: preferenceList,
    goals: goalTree,
    wish_categories: [...activeCategories.values()].sort(byOrder).map((c) => ({ code: c.code, ...label(c) })),
    wishes: [...activeWishes.values()].sort(byOrder).map((w) => toWish(w)),
    relationships: opt('relationship').map(plain),
    occasions: opt('occasion').map(plain),
    participant_options: opt('participant').map(plain),
    refinement_groups: groups,
    limits: { max_explicit_wishes: GIVE3_MAX_EXPLICIT_WISHES },
    step2,
    taxonomyVersion,
  };
}
