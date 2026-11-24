/**
 * lib/structuredMenu.js
 *
 * A4: pure rules for the Structured Menu. Content shape, validation, the content fingerprint Admin decisions are bound to, the status
 * vocabulary and the public selection rule. The status flow itself is enforced in Postgres (migration 203); MENU_TRANSITIONS mirrors it so
 * the API can answer with a clear error and so the rule can be tested without a database.
 *
 * Merchant text is stored exactly as typed and is never translated. `name_en`/`description_en` exist only on items migrated from
 * lg_menu_items, which held two merchant-written languages.
 */
import { createHash, randomUUID } from 'node:crypto';

export const MENU_STATUS = {
  DRAFT: 'DRAFT',
  IN_REVIEW: 'IN_REVIEW',
  CHANGES_REQUIRED: 'CHANGES_REQUIRED',
  APPROVED: 'APPROVED',
  PUBLISHED: 'PUBLISHED',
};

export const MENU_TRANSITIONS = {
  DRAFT: ['IN_REVIEW'],
  IN_REVIEW: ['CHANGES_REQUIRED', 'APPROVED'],
  CHANGES_REQUIRED: [],
  APPROVED: ['PUBLISHED'],
  PUBLISHED: [],
};

export const canTransition = (from, to) => (MENU_TRANSITIONS[from] ?? []).includes(to);

export const MENU_LIMITS = { categories: 50, itemsPerCategory: 200, name: 120, description: 500, maxPriceCents: 100000000 };

const text = (value) => (typeof value === 'string' ? value.trim() : '');

/**
 * Cleans a menu sent by a merchant and reports problems. Drafts may be incomplete (a category with no items yet, an item with no price).
 * `forSubmit` applies the full rule.
 * @param {string} locationId - only an image already stored for this location may stay on an item
 * @returns {{ content: object, errors: { path: string, code: string }[] }}
 */
export function normalizeMenuContent(input, locationId, { forSubmit = false } = {}) {
  const errors = [];
  const categoriesIn = Array.isArray(input?.categories) ? input.categories : null;
  if (!categoriesIn) return { content: { categories: [] }, errors: [{ path: 'categories', code: 'invalid_content' }] };
  if (categoriesIn.length > MENU_LIMITS.categories) errors.push({ path: 'categories', code: 'too_many_categories' });

  const categories = categoriesIn.map((category, ci) => {
    const name = text(category?.name);
    if (!name) errors.push({ path: `categories.${ci}.name`, code: 'name_required' });
    if (name.length > MENU_LIMITS.name) errors.push({ path: `categories.${ci}.name`, code: 'name_too_long' });

    const itemsIn = Array.isArray(category?.items) ? category.items : [];
    if (itemsIn.length > MENU_LIMITS.itemsPerCategory) errors.push({ path: `categories.${ci}.items`, code: 'too_many_items' });
    if (forSubmit && itemsIn.length === 0) errors.push({ path: `categories.${ci}.items`, code: 'category_empty' });

    const items = itemsIn.map((item, ii) => {
      const at = `categories.${ci}.items.${ii}`;
      const itemName = text(item?.name);
      const description = text(item?.description);
      if (!itemName) errors.push({ path: `${at}.name`, code: 'name_required' });
      if (itemName.length > MENU_LIMITS.name) errors.push({ path: `${at}.name`, code: 'name_too_long' });
      if (description.length > MENU_LIMITS.description) errors.push({ path: `${at}.description`, code: 'description_too_long' });

      const price = item?.price_cents;
      const priceMissing = price === null || price === undefined || price === '';
      if (priceMissing) {
        if (forSubmit) errors.push({ path: `${at}.price_cents`, code: 'price_required' });
      } else if (!Number.isInteger(price) || price < 0 || price > MENU_LIMITS.maxPriceCents) {
        errors.push({ path: `${at}.price_cents`, code: 'price_invalid' });
      }

      const out = { id: text(item?.id) || randomUUID(), name: itemName, price_cents: priceMissing ? null : price };
      if (description) out.description = description;
      const nameEn = text(item?.name_en);
      const descriptionEn = text(item?.description_en);
      if (nameEn) out.name_en = nameEn;
      if (descriptionEn) out.description_en = descriptionEn;
      const image = text(item?.image_url);
      if (image && image.includes(`/location-menus/${locationId}/`)) out.image_url = image;
      return out;
    });

    return { id: text(category?.id) || randomUUID(), name, items };
  });

  if (forSubmit && categories.length === 0) errors.push({ path: 'categories', code: 'menu_empty' });
  return { content: { categories }, errors };
}

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** Fingerprint of a frozen revision. Admin decisions must quote it, so a decision always refers to the exact content that was on screen. */
export const hashMenuContent = (content) => createHash('sha256').update(stableStringify(content)).digest('hex');

export function menuCounts(content) {
  const categories = content?.categories ?? [];
  return { categories: categories.length, items: categories.reduce((n, c) => n + (c.items?.length ?? 0), 0) };
}

/**
 * The public selection rule (A4 brief section 4).
 *
 *   not LIVE                          -> nothing
 *   LIVE, photos, no published menu   -> photo menu only
 *   LIVE, photos, published menu      -> both selectors
 *   LIVE, published menu only         -> menu list only
 *   LIVE, neither                     -> nothing (one empty state)
 *
 * @param {{ live: boolean, photoCount: number, publishedRevision: object|null }} input
 * @returns {string[]} the formats to offer, in display order: 'photos', 'list'
 */
export const MENU_VISIBILITY = ['both', 'photos', 'list'];

/**
 * Public formats: only non-empty, approved ones, then the business's own visibility choice (Developer Addendum 16 Nov, point 2):
 * 'photos' hides the Structured Menu, 'list' hides the Photo Menu, 'both' (default) shows whatever is available. Visibility never
 * makes an empty or unapproved format appear.
 */
export function selectPublicMenuFormats({ live, photoCount, publishedRevision, visibility = 'both' }) {
  if (!live) return [];
  const formats = [];
  if (photoCount > 0 && visibility !== 'list') formats.push('photos');
  if (visibility !== 'photos' && publishedRevision?.status === MENU_STATUS.PUBLISHED && menuCounts(publishedRevision.content).items > 0) formats.push('list');
  return formats;
}
