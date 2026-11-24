/**
 * controllers/vendor.claims.controller.js
 */

import * as VendorClaimsService from '../services/vendor.claims.service.js';

// GET /api/vendor/claims/:dashboard_token
export async function getVendorClaims(req, res) {
  try {
    const { dashboard_token } = req.params;
    const { date_filter, location_id } = req.query;

    const result = await VendorClaimsService.getVendorClaims(dashboard_token, { date_filter, location_id });

    if (!result) {
      return res.status(404).json({ error: 'Partner not found' });
    }

    return res.json(result);
  } catch (err) {
    console.error('[vendor.claims] getVendorClaims error', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// PATCH /api/vendor/claims/:dashboard_token/:claim_id/accept
export async function acceptClaim(req, res) {
  try {
    const { dashboard_token, claim_id } = req.params;
    const { table_number } = req.body ?? {};
    const result = await VendorClaimsService.acceptClaim(dashboard_token, claim_id, table_number);

    if (!result)                   return res.status(404).json({ error: 'Partner not found' });
    if (result.error === 'not_found')       return res.status(404).json({ error: 'Claim not found' });
    if (result.error === 'forbidden')       return res.status(403).json({ error: 'Forbidden' });
    if (result.error === 'already_resolved') return res.status(409).json({ error: 'Claim already resolved' });

    return res.json({ claim: result.claim });
  } catch (err) {
    console.error('[vendor.claims] acceptClaim error', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// PATCH /api/vendor/claims/:dashboard_token/:claim_id/reject
export async function rejectClaim(req, res) {
  try {
    const { dashboard_token, claim_id } = req.params;
    const { table_number } = req.body ?? {};
    const result = await VendorClaimsService.rejectClaim(dashboard_token, claim_id, table_number);

    if (!result)                   return res.status(404).json({ error: 'Partner not found' });
    if (result.error === 'not_found')       return res.status(404).json({ error: 'Claim not found' });
    if (result.error === 'forbidden')       return res.status(403).json({ error: 'Forbidden' });
    if (result.error === 'already_resolved') return res.status(409).json({ error: 'Claim already resolved' });

    return res.json({ claim: result.claim });
  } catch (err) {
    console.error('[vendor.claims] rejectClaim error', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
