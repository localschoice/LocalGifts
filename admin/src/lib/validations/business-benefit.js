// Business-only display metadata for the Benefits page. The actual form
// schema, deal-type list, funding options, and shared enums (WEEKDAYS,
// VISIBILITY_OPTIONS, ACTION_TYPE_OPTIONS, USAGE_LIMIT_OPTIONS,
// FUNDING_OPTIONS) live in @/lib/validations/location — the Benefits page
// edits the exact same `deals` rows via the same DealForm admin uses, so
// there's nothing to duplicate here beyond labels for fields admin doesn't
// surface in its own UI.

// Order matters — mirrors the lifecycle: Draft → Planned → Active → Paused → Ended → Archived.
export const MANAGEMENT_STATUS_ORDER = ["draft", "planned", "active", "paused", "ended", "archived"];

export const MANAGEMENT_STATUS_LABELS = {
  draft: "Draft",
  planned: "Planned",
  active: "Active",
  paused: "Paused",
  ended: "Ended",
  archived: "Archived",
};

export const ORDER_APPLICATION_STATUS_LABELS = {
  available: "Available",
  selected: "Selected",
  applied: "Applied",
  released: "Released",
};
