'use client';

import { useQuery } from '@tanstack/react-query';
import { lgCustomerApi } from '@/services/customerApi';
import { MAIN_CATEGORY_ID_TO_GIFT_CATEGORY, resolveCategoryName } from '@/lib/constants/categoryTaxonomy';
import { useLocalization } from '@/providers/LocalizationProvider';

/**
 * Real, admin-managed category taxonomy — `GET /api/categories`, the same
 * endpoint the business sign-up form and Menu/Gift subcategory pickers
 * already use. One shared query (queryKey/queryFn below) so Home's category
 * tiles, Discover's quick-filter chips, and Discover's subcategory rail all
 * read the same cached response instead of three separate fetches.
 */
export function useMainCategories() {
  return useQuery({
    queryKey: ['main-categories'],
    queryFn: () => lgCustomerApi.categories().then((res) => res.data),
    staleTime: 5 * 60 * 1000,
  });
}

/**
 * Active main categories that resolve to a real `gifts.category` filter
 * value (see categoryTaxonomy.js's own doc comment on why not every admin
 * category is guaranteed one) — what Home's tiles and Discover's chips
 * actually render, each carrying the real admin-set, locale-resolved name
 * (migration 150's `name_nl`, not a separate hardcoded i18n dictionary)
 * and image alongside the `giftCategory` value the click should filter by.
 */
export function useBrowsableCategories() {
  const { locale } = useLocalization();
  const query = useMainCategories();
  const categories = (query.data ?? [])
    .filter((c) => c.is_active && MAIN_CATEGORY_ID_TO_GIFT_CATEGORY[c.id])
    .map((c) => ({ ...c, name: resolveCategoryName(c, locale), description: (locale === 'nl' ? c.description_nl || c.description_en : c.description_en || c.description_nl) || null, giftCategory: MAIN_CATEGORY_ID_TO_GIFT_CATEGORY[c.id] }));
  return { ...query, data: categories };
}

/**
 * Review #9 — subcategories grouped under each currently-selected main
 * category (DB-driven, same cached `/api/categories` response). Returns
 * `[{ giftCategory, name, subs: [{id, name, ...}] }]` in the order the
 * categories were selected; categories with no active subcategories are
 * omitted. `allSubIdsByCategory(giftCategory)` is used to clear a removed
 * category's children.
 */
const SMOKE_RE = /\[SMOKE TEST\]/i;

export function useCategorySubGroups(selectedGiftCategories) {
  const { locale } = useLocalization();
  const { data } = useMainCategories();
  const all = (data ?? []).filter((c) => c.is_active && MAIN_CATEGORY_ID_TO_GIFT_CATEGORY[c.id]);
  const byGift = new Map(all.map((c) => [MAIN_CATEGORY_ID_TO_GIFT_CATEGORY[c.id], c]));
  // Brief 1 Dec 2026 (#7): test records ("[SMOKE TEST] ...") never show to customers; groups follow the category tile order.
  const toSubs = (c) => (c?.subcategories ?? []).filter((s) => s.is_active && !SMOKE_RE.test(`${s.name ?? ''} ${s.name_nl ?? ''}`)).map((s) => ({ ...s, name: resolveCategoryName(s, locale) }));
  const selected = new Set(selectedGiftCategories ?? []);
  const groups = all
    .map((c) => MAIN_CATEGORY_ID_TO_GIFT_CATEGORY[c.id])
    .filter((g, i, arr) => selected.has(g) && arr.indexOf(g) === i)
    .map((g) => ({ giftCategory: g, name: resolveCategoryName(byGift.get(g) ?? {}, locale), subs: toSubs(byGift.get(g)) }))
    .filter((g) => g.subs.length > 0);
  const subIdsOf = (giftCategory) => toSubs(byGift.get(giftCategory)).map((s) => s.id);
  return { groups, subIdsOf };
}
