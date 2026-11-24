/**
 * lib/availability.js
 *
 * Review #10 - the three consumer-facing availability states.
 *
 *   live              sold and redeemable
 *   stopped_for_sale  no NEW sales; vouchers already bought stay redeemable
 *   not_redeemable    no sales and no redemption (customers are pointed to support)
 *
 * Admin sets `availability_state` on a Gift and/or on a business (location).
 * The state a customer sees is derived here from those plus the existing
 * INTERNAL states (draft / paused / archived Gift, inactive business, past its
 * sales end date, sold out), which stay internal: any of them simply means
 * "stopped for sale". Only an Admin override can make something NOT_REDEEMABLE,
 * so a pause, an archive or a closing business can never invalidate a voucher
 * someone already paid for.
 */

import { hasNoSellableAmounts } from './giftAmounts.js';

export const AVAILABILITY = {
  LIVE: 'live',
  STOPPED_FOR_SALE: 'stopped_for_sale',
  NOT_REDEEMABLE: 'not_redeemable',
};

export const AVAILABILITY_STATES = Object.values(AVAILABILITY);

// Worst-first, so the stronger restriction of a Gift and its business wins.
const SEVERITY = { [AVAILABILITY.LIVE]: 0, [AVAILABILITY.STOPPED_FOR_SALE]: 1, [AVAILABILITY.NOT_REDEEMABLE]: 2 };

/** The stronger of two Admin-set states (missing = live). */
export function worstAvailability(a, b) {
  const x = a ?? AVAILABILITY.LIVE;
  const y = b ?? AVAILABILITY.LIVE;
  return SEVERITY[x] >= SEVERITY[y] ? x : y;
}

/** The Admin-set state that applies to a purchased Gift (its own or its business's, whichever is stronger). */
export function adminAvailability({ gift, location }) {
  return worstAvailability(gift?.availability_state, location?.availability_state);
}

/** True when the location belongs to a partner that is not LIVE (onboarding not finished, or switched off by Admin). */
export function isPartnerNotLive(location) {
  if (!location?.partner_id) return false;
  const partner = location.partner;
  // undefined = the caller forgot to select it (a code bug, fail loudly); null = no such partner row (fail closed).
  if (partner === undefined) throw new Error('consumerAvailability: location.partner was not selected');
  if (partner === null) return true;
  return partner.onboarding_status !== 'live' || partner.active === false;
}

/**
 * Consumer-facing state + a reason code for the UI.
 *
 * @param {{ gift: object, location: object }} input - gift needs status/end_date/
 *   quantity_limit/quantity_sold/availability_state; location needs active/availability_state
 * @returns {{ state: 'live'|'stopped_for_sale'|'not_redeemable', reason: string|null }}
 */
export function consumerAvailability({ gift, location }) {
  const admin = adminAvailability({ gift, location });
  if (admin === AVAILABILITY.NOT_REDEEMABLE) return { state: AVAILABILITY.NOT_REDEEMABLE, reason: 'not_redeemable' };
  if (admin === AVAILABILITY.STOPPED_FOR_SALE) return { state: AVAILABILITY.STOPPED_FOR_SALE, reason: 'stopped_by_admin' };

  if (gift?.status && gift.status !== 'published') {
    return { state: AVAILABILITY.STOPPED_FOR_SALE, reason: gift.status === 'draft' ? 'draft' : 'not_published' };
  }
  if (location && location.active === false) return { state: AVAILABILITY.STOPPED_FOR_SALE, reason: 'business_closed' };
  // Points 1-4 mapping row 25 (10 Nov): a business that has not finished Confirm Go Live (or that Admin switched off) sells nothing,
  // even when its location and Gift look published. Callers must select `partner_id, partner:partners(onboarding_status, active)`;
  // a location without a partner is Admin-managed and is decided by `active` alone (same rule as lib/businessLive.js).
  if (isPartnerNotLive(location)) return { state: AVAILABILITY.STOPPED_FOR_SALE, reason: 'business_not_live' };
  // Client decision 11 Nov: a multi-amount Value Gift sells only the amounts its business enabled; with none it is off sale (this is also
  // the old hidden Flexible Voucher, Review 16 Oct #45). Only sales stop: issued Gifts keep redeeming.
  if (hasNoSellableAmounts(gift)) return { state: AVAILABILITY.STOPPED_FOR_SALE, reason: 'no_amounts' };
  if (gift?.end_date && new Date(gift.end_date) < new Date()) return { state: AVAILABILITY.STOPPED_FOR_SALE, reason: 'expired' };
  if (gift?.quantity_limit != null && (gift.quantity_sold ?? 0) >= gift.quantity_limit) return { state: AVAILABILITY.STOPPED_FOR_SALE, reason: 'sold_out' };
  return { state: AVAILABILITY.LIVE, reason: null };
}
