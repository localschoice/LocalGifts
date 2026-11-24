// Pages that only make sense for a logged-in customer. If the user logs out while
// sitting on one of these (see Header.js / MobileNavSheet.js's logout handlers),
// they're immediately navigated to home instead of being left on stale private content.
export const PROTECTED_PAGES = [
  "dashboard",
  "my-pass",
  "pass-details",
  "my-referrals",
  "settings",
  "activity",
  "profile",
  "payments",
  "likes",
];
