/**
 * Bridges the two real, genuinely separate category concepts this app has:
 *
 *  - The admin-managed taxonomy (`main_categories`/`category_labels`,
 *    localhost:3002/admin/categories) — real rows with a name, slug,
 *    image_url, is_active, sort_order, served publicly via
 *    `GET /api/categories` (`useMainCategories` hook). This is the single
 *    source of truth for category NAME and IMAGE.
 *  - The legacy `gifts.category` CHECK-enum column (`lib/constants/gifts.js`
 *    GIFT_CATEGORIES) — a fixed, small set of values Discover's own Gift
 *    list is actually filtered by server-side. Renaming/re-imaging a
 *    category in admin never changes this enum.
 *
 * The current live `main_categories` data happens to have exactly one row
 * per legacy enum value (seeded together, `BACKEND/scripts/
 * seed-client-categories.js`) — this map is that real, current
 * correspondence.
 *
 * Direct user report/fix (2026-09-23): this used to be keyed by the admin
 * taxonomy's own `slug` — renaming a category in /admin/categories
 * ("Services & Care" -> "Services") regenerated its slug too, which broke
 * this lookup and made the whole category silently vanish from the
 * LocalGifts app. That regeneration is now stopped at the source
 * (BACKEND/services/admin.main-categories.service.js:update no longer
 * re-derives `slug` from a renamed `name`), but the user explicitly asked
 * for this to be safe even if that ever changes again — so this map is now
 * keyed by each category's real, permanent `id` (a UUID primary key, never
 * editable by ANY admin action, unlike `slug`/`name` which are). A rename
 * literally cannot touch this key any more, by construction, not just by
 * current backend behavior.
 *
 * Still NOT a guaranteed 1:1 invariant: an admin could add a 5th main
 * category with no legacy counterpart. Every consumer of this map filters
 * main categories down to ones that resolve here, rather than assuming
 * every admin category has a matching Gift filter — the honest degrade for
 * that real, possible gap, not a crash or a silently-broken filter click.
 */
export const MAIN_CATEGORY_ID_TO_GIFT_CATEGORY = {
  '3a62bb74-0808-4bdd-b94b-b4dd20bbe4dc': 'shops',        // Shops (slug: shops)
  '9a3dae7b-2340-4373-bc39-fe41027f59f3': 'eat_drink',     // Eat & Drink (slug: eat-drink)
  '53c1bc93-bc29-4647-a3a1-3909dc375fdc': 'experiences',   // Experiences (slug: experiences)
  '7f391da4-2212-41c1-8d6e-eff1b83ebeb8': 'services_care', // Services & Care (slug: services-care)
};

/**
 * Real per-locale name (migration 150, `name_nl` alongside the existing
 * `name`/English column) — not a hardcoded, hand-maintained translation
 * dictionary that can silently drift from what an admin actually set.
 * `name_nl` is always backfilled to at least equal `name` at the DB level
 * (never null/blank), so this never needs a further fallback.
 */
export function resolveCategoryName(category, locale) {
  return locale === 'nl' ? (category.name_nl || category.name) : category.name;
}
