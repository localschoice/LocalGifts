/**
 * constants/fulfilment.js
 *
 * Busy mode — a temporary self-service prep-time bump a partner can toggle
 * from the Business OS Overview page. Shared between
 * services/business.availability.service.js (toggle + stats) and
 * services/fulfilment.service.js (actually bumps generated slot times, for
 * both the Business OS estimate and the public customer-facing one).
 */

export const BUSY_MODE_EXTRA_PREP_MINUTES = 15; // added to prep time while busy mode is active
export const BUSY_MODE_DURATION_MINUTES = 120; // how long a toggle-on lasts before auto-reverting
