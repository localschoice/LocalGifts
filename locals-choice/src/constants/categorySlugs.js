// Eat & Drink has two known slugs in the wild: "food" (legacy) and "eat-drink"
// (the actual live API slug — confirmed against the dev DB: main_categories has no
// "food" row at all, only "eat-drink"). Kept as a list rather than hardcoding
// "eat-drink" alone since categoryIcons.js/categoryText.js/Locations.js already treat
// this as environment/seed-dependent; single source of truth for that membership
// check so it isn't redefined per file (see Locations.js's former local
// EAT_DRINK_SLUGS, CuisineFields.js, Preferences.js, onboarding step 2/Ready).
export const EAT_DRINK_SLUGS = ["food", "eat-drink"];

export const isEatDrinkSlug = (slug) => EAT_DRINK_SLUGS.includes(slug);

// Direct user bug report (2026-09-17), and direct user follow-up correction
// after the first fix: the admin categories page's own `update()`
// (BACKEND/services/admin.main-categories.service.js) always regenerates
// `slug` from `name` on every rename (`slug: slugify(name)`). "Groceries"
// was renamed to "Shops" and "Services" to "Services & Care" at some point
// — their live API slugs silently changed underneath every hardcoded
// "groceries"/"services" slug comparison in this codebase, which is why
// Row 1 on /locations only ever showed Eat & Drink and Experiences.
//
// The first fix aliased both the old and new slug — the user correctly
// pointed out that's still fragile: it hardcodes today's admin-typed name
// as a second slug, and would silently break again the NEXT time someone
// renames either category, exactly the same way. A category's `id` is the
// one thing admin renaming it can never change — it's the real Postgres
// primary key, only a delete+recreate changes it. Matching on `id` instead
// of `slug`/`name` means Locations.js and LocalDiscoverySection.js's
// special-cased behavior (which fulfilment options to offer, which icon)
// keeps working through any FUTURE rename too, not just this one — no
// alias list to remember to update ever again.
//
// Confirmed against the live DB (2026-09-17) — GET /api/categories:
//   3a62bb74-0808-4bdd-b94b-b4dd20bbe4dc = "Shops" (id, was named "Groceries")
//   7f391da4-2212-41c1-8d6e-eff1b83ebeb8 = "Services & Care" (id, was "Services")
// A category's NAME is now read straight from the live API everywhere
// (Locations.js no longer overrides it) — only the internal "which known
// category is this" identity below is pinned to these ids. If admin ever
// deletes and recreates one of these from scratch (not a rename — a new
// row, new id), these two constants need updating once, same as adding
// support for a brand-new category would.
export const GROCERIES_CATEGORY_ID = "3a62bb74-0808-4bdd-b94b-b4dd20bbe4dc";
export const SERVICES_CATEGORY_ID = "7f391da4-2212-41c1-8d6e-eff1b83ebeb8";

// Maps a live category object (needs `.id` and `.slug`) to its stable,
// canonical concept key ("groceries"/"eat-drink"/"services"/…). Everywhere
// in this codebase that keys internal logic (icons, fallback text,
// fulfilment options, isGroceriesCategory-style checks) off "which known
// category is this" should look it up through here — id-matched for
// Groceries/Services (rename-proof), slug-matched for Eat & Drink (a
// genuinely different concern: possibly a different ROW across
// environments/seed state, where id-matching wouldn't help — see
// EAT_DRINK_SLUGS's own comment). Any category not one of these three
// known ones (Experiences, or anything new admin adds) passes through as
// its own real slug — this app has no special-cased behavior for it, and
// never hides or renames it; see Locations.js's own updated comment.
export function canonicalCategorySlug(category) {
  if (EAT_DRINK_SLUGS.includes(category.slug)) return "eat-drink";
  if (category.id === GROCERIES_CATEGORY_ID) return "groceries";
  if (category.id === SERVICES_CATEGORY_ID) return "services";
  return category.slug;
}
