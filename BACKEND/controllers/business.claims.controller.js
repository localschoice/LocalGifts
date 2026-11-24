/**
 * controllers/business.claims.controller.js
 *
 * Business OS Claims — physical QR benefit verification board. Mounted
 * under /api/business (requirePartnerAuth), matching every other Business
 * OS resource in routes/business.js.
 */

import * as businessClaimsService from '../services/business.claims.service.js';

function handleError(err, res) {
  if (err.code && err.status) {
    return res.status(err.status).json({ error: err.code, message: err.message });
  }
  console.error('[business.claims] Unexpected error:', err);
  return res.status(500).json({ error: 'Internal server error' });
}

export async function listClaims(req, res) {
  try {
    const { partnerId } = req.partner;
    const { locationId } = req.params;

    const result = await businessClaimsService.listClaimsForLocation(locationId, partnerId);
    return res.status(200).json(result);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function acceptClaim(req, res) {
  try {
    const { partnerId } = req.partner;
    const { claimId } = req.params;
    const { table_number } = req.body ?? {};

    const claim = await businessClaimsService.acceptClaim(claimId, partnerId, table_number);
    return res.status(200).json({ claim });
  } catch (err) {
    return handleError(err, res);
  }
}

export async function rejectClaim(req, res) {
  try {
    const { partnerId } = req.partner;
    const { claimId } = req.params;
    const { table_number } = req.body ?? {};

    const claim = await businessClaimsService.rejectClaim(claimId, partnerId, table_number);
    return res.status(200).json({ claim });
  } catch (err) {
    return handleError(err, res);
  }
}
