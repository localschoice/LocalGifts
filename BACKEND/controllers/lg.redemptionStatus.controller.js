/**
 * controllers/lg.redemptionStatus.controller.js
 *
 * Additional task #3 (30 Nov 2026): the light redemption-status reads the customer's QR / code screen polls while it is open, so the
 * phone can show "Gift verzilverd!" the moment staff commit a redemption. See services/lg.redemptionStatus.service.js for the scope.
 *
 *   GET /api/lg/me/gifts/:instanceId/redemption-status   (requireCustomerAuth, owner only)
 *   GET /api/lg/reveal/:secure_token/redemption-status   (the Gift link; never for a scheduled Gift or the sender)
 */
import { getRedemptionStatusByToken, getRedemptionStatusForOwner } from '../services/lg.redemptionStatus.service.js';
import { getOptionalCustomer } from '../middleware/requireCustomerAuth.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getMyGiftRedemptionStatus(req, res) {
  try {
    if (!UUID_RE.test(req.params.instanceId ?? '')) return res.status(404).json({ error: 'Gift not found', code: 'not_found' });
    const status = await getRedemptionStatusForOwner(req.params.instanceId, req.customer.customerId);
    if (!status) return res.status(404).json({ error: 'Gift not found', code: 'not_found' });
    res.set('Cache-Control', 'no-store');
    return res.status(200).json(status);
  } catch (err) {
    console.error('[lg.redemptionStatus] owner error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

export async function getRevealRedemptionStatus(req, res) {
  try {
    const result = await getRedemptionStatusByToken(req.params.secure_token, () => getOptionalCustomer(req));
    if (result.error === 'not_holder') return res.status(403).json({ error: 'Only the recipient can follow this Gift', code: 'not_holder' });
    if (result.error) return res.status(404).json({ error: 'Gift not found', code: 'not_found' });
    res.set('Cache-Control', 'no-store');
    return res.status(200).json(result.status);
  } catch (err) {
    console.error('[lg.redemptionStatus] token error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
