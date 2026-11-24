/**
 * controllers/business.payouts.controller.js
 *
 * Business OS payout details + upcoming payable + batch history. Mounted
 * under /api/business (requirePartnerAuth + requirePartnerPermission('finance')),
 * matching business.orders.controller.js's Finance endpoint.
 *
 * Endpoints:
 *   GET   /api/business/payout-details   → getPayoutDetails
 *   PATCH /api/business/payout-details   → updatePayoutDetails (Owner only)
 *   GET   /api/business/payouts/summary  → getPayoutSummary
 *   GET   /api/business/payouts/batches  → listPayoutBatches
 */

import * as payoutService from '../services/payout.service.js';
import { PAYOUT_DAY, PAYOUT_TERMS_VERSION, PAYOUT_TERMS_TEXT } from '../constants/payouts.js';

function handleError(err, res) {
  if (err.code && err.status) {
    return res.status(err.status).json({ error: err.code, message: err.message });
  }
  console.error('[business.payouts] Unexpected error:', err);
  return res.status(500).json({ error: 'Internal server error' });
}

export async function getPayoutDetails(req, res) {
  try {
    const { partnerId } = req.partner;
    const details = await payoutService.getPayoutDetails(partnerId);
    return res.status(200).json({ details, verification_status: details?.verification_status ?? 'missing' });
  } catch (err) {
    return handleError(err, res);
  }
}

export async function updatePayoutDetails(req, res) {
  try {
    // Bank details are Owner-only — a Manager/Staff with the `finance`
    // permission template can view payouts but not redirect where the
    // vendor's money gets sent.
    if (req.partner.role !== 'owner') {
      return res.status(403).json({ error: 'owner_only', message: 'Only the account Owner can edit payout details' });
    }

    const { partnerId, profileId } = req.partner;
    const { account_holder_name, iban, bank_name, agree_to_terms } = req.body;

    if (!account_holder_name || typeof account_holder_name !== 'string' || !account_holder_name.trim()) {
      return res.status(400).json({ error: 'validation_error', message: 'Account holder name is required' });
    }
    if (!iban || typeof iban !== 'string' || !iban.trim()) {
      return res.status(400).json({ error: 'validation_error', message: 'IBAN is required' });
    }
    if (!bank_name || typeof bank_name !== 'string' || !bank_name.trim()) {
      return res.status(400).json({ error: 'validation_error', message: 'Bank name is required' });
    }

    const result = await payoutService.upsertPayoutDetails(partnerId, profileId, {
      accountHolderName: account_holder_name,
      iban,
      bankName: bank_name,
      agreeToTerms: agree_to_terms === true,
    });

    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function getPayoutSummary(req, res) {
  try {
    const { partnerId } = req.partner;
    const upcoming = await payoutService.getUpcomingPayableForPartner(partnerId);
    return res.status(200).json({
      ...upcoming,
      payout_day: PAYOUT_DAY,
      terms_version: PAYOUT_TERMS_VERSION,
      terms_text: PAYOUT_TERMS_TEXT,
    });
  } catch (err) {
    return handleError(err, res);
  }
}

export async function listPayoutBatches(req, res) {
  try {
    const { partnerId } = req.partner;
    const batches = await payoutService.getPayoutBatchHistoryForPartner(partnerId);
    return res.status(200).json(batches);
  } catch (err) {
    return handleError(err, res);
  }
}
