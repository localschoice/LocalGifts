"use client";

/**
 * Shared pieces of the A4 Admin Menu Review. Merchant text is marked data-no-translate so the Dutch screen translator leaves it as typed.
 * Strings with numbers are template literals on purpose: the translator matches whole text nodes, and `{n} items` would be two.
 */

const STATUS_LABEL = {
  DRAFT: "Draft",
  IN_REVIEW: "In review",
  CHANGES_REQUIRED: "Changes required",
  APPROVED: "Approved",
  PUBLISHED: "Published",
};

const STATUS_STYLE = {
  DRAFT: "bg-muted text-muted-fg border-border",
  IN_REVIEW: "bg-yellow-50 text-yellow-700 border-yellow-200",
  CHANGES_REQUIRED: "bg-orange-50 text-orange-700 border-orange-200",
  APPROVED: "bg-sky-50 text-sky-700 border-sky-200",
  PUBLISHED: "bg-success/10 text-success border-success/20",
};

export function MenuStatusBadge({ status }) {
  return (
    <span className={`w-fit inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[status] ?? ""}`}>
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

export function formatCents(cents) {
  if (cents == null) return "—";
  return `€ ${Math.floor(cents / 100)},${String(cents % 100).padStart(2, "0")}`;
}

function flatten(content) {
  const map = new Map();
  for (const category of content?.categories ?? []) {
    for (const item of category.items ?? []) map.set(item.id, { ...item, category: category.name });
  }
  return map;
}

/** Added, removed and changed items between the public menu and the submitted one. */
export function compareMenus(submitted, published) {
  const next = flatten(submitted);
  const prev = flatten(published);
  const added = [...next.values()].filter((i) => !prev.has(i.id));
  const removed = [...prev.values()].filter((i) => !next.has(i.id));
  const changed = [...next.values()].filter((i) => {
    const old = prev.get(i.id);
    return old && (old.name !== i.name || old.price_cents !== i.price_cents || (old.description ?? "") !== (i.description ?? "") || old.category !== i.category);
  }).map((i) => ({ item: i, old: prev.get(i.id) }));
  return { added, removed, changed };
}

export function MenuContent({ content }) {
  return (
    <div className="space-y-4">
      {(content?.categories ?? []).map((category) => (
        <div key={category.id}>
          <p className="flex items-center justify-between text-sm font-semibold text-charcoal">
            <span data-no-translate>{category.name}</span>
            <span className="text-xs font-normal text-muted-fg">{`${category.items?.length ?? 0} items`}</span>
          </p>
          <ul className="mt-1 divide-y divide-border rounded-lg border border-border bg-surface">
            {(category.items ?? []).map((item) => (
              <li key={item.id} className="flex items-start justify-between gap-3 px-3 py-2">
                <span className="min-w-0" data-no-translate>
                  <span className="block text-sm text-charcoal">{item.name}</span>
                  {item.description && <span className="block text-xs text-muted-fg">{item.description}</span>}
                </span>
                <span className="shrink-0 text-sm font-medium tabular-nums text-charcoal">{formatCents(item.price_cents)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
