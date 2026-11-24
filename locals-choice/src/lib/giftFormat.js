// Shared formatting helpers for the Localgifts public site. All money
// fields from the API are integer cents (API_DOCS.md §38).

export function formatCents(cents, locale = "en") {
  if (cents === null || cents === undefined) return "";
  return new Intl.NumberFormat(locale === "nl" ? "nl-NL" : "en-GB", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
  }).format(cents / 100);
}

export function lgTitle(entity, locale = "en") {
  if (!entity) return "";
  return (locale === "nl" ? entity.title_nl : entity.title_en) || entity.title_en || entity.title_nl || "";
}

export function lgDescription(entity, locale = "en") {
  if (!entity) return "";
  return (
    (locale === "nl" ? entity.description_nl : entity.description_en) ||
    entity.description_en ||
    entity.description_nl ||
    ""
  );
}

export function lgConditions(entity, locale = "en") {
  if (!entity) return "";
  return (
    (locale === "nl" ? entity.offer_conditions_nl : entity.offer_conditions_en) ||
    entity.offer_conditions_en ||
    entity.offer_conditions_nl ||
    ""
  );
}

export function formatDate(iso, locale = "en") {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString(locale === "nl" ? "nl-NL" : "en-GB", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export function formatDateTime(iso, locale = "en") {
  if (!iso) return "";
  return new Date(iso).toLocaleString(locale === "nl" ? "nl-NL" : "en-GB", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
