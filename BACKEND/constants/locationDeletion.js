/**
 * constants/locationDeletion.js
 *
 * Status vocabulary for `location_deletion_requests`
 * (096_business_settings_and_location_deletion.sql) — a partner's request
 * to have their own location removed from Locals Choice, mirroring the
 * customer account-deletion flow's admin-review pattern
 * (constants/accountDeletion.js).
 */

export const LOCATION_DELETION_REQUEST_STATUS = {
  PENDING:  'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
};
