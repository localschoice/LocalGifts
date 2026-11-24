// TASK 36 (Phase 8, part 2) — shared between the Partners list page's status
// badge column and PartnerDetailModal's review section, so the two can't
// silently drift into different color conventions. Matches
// DeletionRequestsPage's own STATUS_STYLE/STATUS_LABEL pattern.
// Onboarding Admin (Track 04, TASK 3) — `paid_awaiting_activation` added.
// Real, disclosed gap found while building the Review Queue: this map
// predates TASK 1 (Tracks 03+04)'s Onboarding State Machine Rework, which
// added this 7th `onboarding_status` value — without this entry, both this
// existing Partners list page AND PartnerDetailModal.jsx would have shown
// the raw string via their own `?? partner.onboarding_status` fallback
// instead of a real label/style, for every business currently in that
// state. Fixed here (the one shared map both already read), not by adding
// a second, competing map anywhere else.
export const ONBOARDING_STATUS_STYLE = {
  live:                      "bg-muted text-muted-fg border-border",
  draft:                     "bg-gray-50 text-gray-600 border-gray-200",
  in_review:                 "bg-yellow-50 text-yellow-700 border-yellow-200",
  changes_required:          "bg-orange-50 text-orange-700 border-orange-200",
  approved_awaiting_payment: "bg-blue-50 text-blue-700 border-blue-200",
  paid_awaiting_activation:  "bg-indigo-50 text-indigo-700 border-indigo-200",
  rejected:                  "bg-red-50 text-red-600 border-red-200",
};

export const ONBOARDING_STATUS_LABEL = {
  live:                      "Live",
  draft:                     "Draft",
  in_review:                 "In review",
  changes_required:          "Changes required",
  approved_awaiting_payment: "Awaiting payment",
  paid_awaiting_activation:  "Awaiting activation",
  rejected:                  "Rejected",
};
