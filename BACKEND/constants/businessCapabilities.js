/**
 * constants/businessCapabilities.js
 *
 * Business Capabilities System (Phase 2, TASK 2) — which product a business
 * (a `partners` row) is allowed to access at all, independent of business
 * type and independent of the staff-level permission_templates system
 * (constants/teamPermissions.js — that answers "can this staff member use
 * a product the business already has"; this answers "does the business have
 * the product at all"). See db/migrations/120_business_capabilities.sql for
 * the full scope decision (partner-level, not location-level).
 */

export const CAPABILITY = {
  GIFTS:        'gifts',
  ORDERING:     'ordering',
  PICKUP:       'pickup',
  DELIVERY:     'delivery',
  RESERVATIONS: 'reservations',
  BOOKINGS:     'bookings',
};

export const CAPABILITY_KEYS = Object.values(CAPABILITY);

export const CAPABILITY_LABELS = {
  [CAPABILITY.GIFTS]:        'Gifts',
  [CAPABILITY.ORDERING]:     'Ordering',
  [CAPABILITY.PICKUP]:       'Pickup',
  [CAPABILITY.DELIVERY]:     'Delivery',
  [CAPABILITY.RESERVATIONS]: 'Reservations',
  [CAPABILITY.BOOKINGS]:     'Bookings',
};

/**
 * Capabilities that are actually live products today, vs. reserved for a
 * future launch (LC ordering/pickup/delivery/reservations/bookings are
 * either already ungated live features or not yet built — see the scope
 * note in 120_business_capabilities.sql). Only LIVE_CAPABILITIES are ever
 * gated by requireBusinessCapability today; the rest exist as valid enum
 * values now so admin can pre-configure a business ahead of a future
 * feature launch without another migration.
 */
export const LIVE_CAPABILITIES = [CAPABILITY.GIFTS];

/**
 * Default `enabled` value when a business has no row at all for a given
 * capability ("no row = disabled" — see migration comment). Every
 * capability defaults to false; business type may inform what an admin
 * chooses to turn on for a new business, but nothing is auto-granted by
 * type per the client's spec ("business type may help determine sensible
 * defaults, but the actual enabled capabilities should remain configurable").
 */
export const CAPABILITY_DEFAULT_ENABLED = false;

export function isValidCapability(value) {
  return CAPABILITY_KEYS.includes(value);
}
