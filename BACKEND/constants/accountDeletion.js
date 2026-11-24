/**
 * constants/accountDeletion.js
 *
 * Status values for the customer account-deletion approval workflow.
 */

export const DELETION_REQUEST_STATUS = {
  PENDING:  'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
};

export const PROFILE_STATUS = {
  ACTIVE:              'active',
  DELETION_REQUESTED:  'deletion_requested',
  DELETED:             'deleted',
};
