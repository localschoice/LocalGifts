// Client-side helpers for the Structured Menu editor. The server repeats every check (BACKEND/lib/structuredMenu.js).

export function countMenu(content) {
  const categories = content?.categories ?? [];
  return { categories: categories.length, items: categories.reduce((n, c) => n + (c.items?.length ?? 0), 0) };
}

/** What still stops this menu from being submitted. */
export function menuReviewChecks(content) {
  const categories = content?.categories ?? [];
  const items = categories.flatMap((c) => c.items ?? []);
  return {
    categories: categories.length > 0 && categories.every((c) => c.name?.trim() && (c.items?.length ?? 0) > 0),
    items: items.length > 0 && items.every((i) => i.name?.trim() && Number.isInteger(i.price_cents) && i.price_cents >= 0),
  };
}
