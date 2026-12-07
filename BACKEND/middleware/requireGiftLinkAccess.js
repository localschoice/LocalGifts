/**
 * middleware/requireGiftLinkAccess.js
 *
 * Gift security (7 Dec 2026): the endpoints reached with a Gift link next to the Reveal itself (voucher download, redemption status, home
 * delivery) follow the same access rule as the Reveal (services/lg.giftReceiptCode.service.js:giftLinkAccess). A shared Gift with a
 * Receipt code needs a valid device session (X-Gift-Access); a Gift saved to an account answers only its owner. An unknown token passes
 * through, so each handler keeps its own 404.
 */
import { accessTokenFrom, giftLinkAccess, loadLinkInstance, RECEIPT_ACCESS } from '../services/lg.giftReceiptCode.service.js';
import { getOptionalCustomer } from './requireCustomerAuth.js';

export async function requireGiftLinkAccess(req, res, next) {
  try {
    const instance = await loadLinkInstance(req.params.secure_token);
    if (!instance) return next();
    const viewer = req.headers?.authorization || req.cookies?.customer_token ? await getOptionalCustomer(req) : null;
    const { access } = await giftLinkAccess(instance, { viewer, accessToken: accessTokenFrom(req) });
    if (access === RECEIPT_ACCESS.OPEN) return next();
    res.set('Cache-Control', 'no-store');
    return res.status(403).json({ error: access === RECEIPT_ACCESS.OWNER_ONLY ? 'owner_only' : 'receipt_code_required', code: access });
  } catch (err) {
    console.error('[requireGiftLinkAccess] error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
