/**
 * lib/businessLive.js
 *
 * A4: is this location's public content (gallery, Photo Menu, Structured Menu) allowed to be shown? Same rule as the SQL function
 * lg_location_is_live (migration 203); keep them in step.
 *
 *   - location.active                    Confirm Go Live turns this on; Admin can turn it off.
 *   - partner live and active            onboarding_status, plus the Admin on/off switch on partners. A location with no partner is an
 *                                        Admin-managed location: `active` alone decides, as it always has.
 *   - availability_state not_redeemable  the strongest Admin stop. stopped_for_sale is only a sales pause and stays LIVE.
 *
 * This reads existing state and never changes it. It is independent of the Store Page itself, which stays reachable for an active
 * location so someone holding a voucher can still find the business.
 */

export const LOCATION_LIVE_FIELDS = 'id, active, partner_id, availability_state, partner:partners(onboarding_status, active)';

export function isLocationLive(location) {
  if (!location || location.active !== true) return false;
  if (location.availability_state === 'not_redeemable') return false;
  if (!location.partner_id) return true;
  return location.partner?.onboarding_status === 'live' && location.partner?.active === true;
}
