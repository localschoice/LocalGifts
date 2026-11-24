/**
 * services/eligibility.service.js
 *
 * Single source of truth for "is this Location/Benefit allowed to be shown
 * to this customer right now" — reused by Home, Discover, notifications and
 * email so all four surfaces apply identical rules (client requirement).
 */

export function isLocationActive(location) {
  return !!location?.active;
}

// A benefit whose management_status is explicitly one of these is never
// shown publicly, even if `active` somehow says otherwise — `active` is
// kept in lockstep with management_status by every write path (admin's
// create/toggle/update, Business OS's create/setManagementStatus), but
// this is the independent, "respects the status" guard against them ever
// drifting apart. draft/planned/null are NOT included: admin-created
// deals default to management_status='draft' at the column level and are
// still legitimately live/public whenever `active` is true.
const HIDDEN_MANAGEMENT_STATUSES = ['paused', 'ended', 'archived'];

/**
 * Deal must be turned on, not paused/ended/archived, and past its
 * (auto-set) publish date.
 */
export function isDealPublishedAndActive(deal, now = new Date()) {
  if (!deal?.active) return false;
  if (deal?.management_status && HIDDEN_MANAGEMENT_STATUSES.includes(deal.management_status)) return false;
  if (deal.published_at && new Date(deal.published_at) > now) return false;
  return true;
}

/**
 * Deal must be inside its optional start_date/end_date validity window.
 */
export function isDealCurrentlyValid(deal, now = new Date()) {
  if (deal?.start_date && new Date(deal.start_date) > now) return false;
  if (deal?.end_date && new Date(deal.end_date) < now) return false;
  return true;
}

/**
 * Login/pass/reveal gating from deals.visibility:
 *   public         — anyone
 *   login_required — must be a logged-in customer
 *   pass_required  — must hold a currently active pass
 * An active pass implies logged-in, so it also satisfies login_required.
 */
export function canViewDeal(deal, { isLoggedIn = false, hasActivePass = false } = {}) {
  const visibility = deal?.visibility ?? 'public';
  if (visibility === 'pass_required') return hasActivePass;
  if (visibility === 'login_required') return isLoggedIn || hasActivePass;
  return true;
}

/**
 * Deal-level eligibility, independent of who's asking: on, published, and
 * inside its validity window.
 */
export function isDealEligible(deal, { now } = {}) {
  return isDealPublishedAndActive(deal, now) && isDealCurrentlyValid(deal, now);
}

/**
 * Full check: is this Location + Benefit allowed to be ranked, shown, or
 * notified to this specific customer, right now.
 */
export function isVisibleToCustomer(location, deal, ctx = {}) {
  return (
    isLocationActive(location) &&
    isDealEligible(deal, ctx) &&
    canViewDeal(deal, ctx)
  );
}
