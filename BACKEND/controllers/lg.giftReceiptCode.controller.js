/**
 * controllers/lg.giftReceiptCode.controller.js
 *
 * Gift security (7 Dec 2026), see services/lg.giftReceiptCode.service.js.
 *   POST /api/lg/reveal/:secure_token/receipt-code      the recipient enters the Receipt code (no account needed)
 *   POST /api/lg/me/given/:instanceId/receipt-code      "New code": the signed-in sender replaces the code
 * Responses never say why a code was wrong, and the code is never logged.
 */
import { renewReceiptCode, verifyReceiptCode } from '../services/lg.giftReceiptCode.service.js';

const noStore = (res) => res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });

export async function postReceiptCode(req, res) {
  noStore(res);
  try {
    const result = await verifyReceiptCode({ secureToken: req.params.secure_token, code: req.body?.code, ip: req.ip });
    return res.status(200).json(result);
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({
        error: err.code,
        ...(err.retryAfterSeconds ? { retry_after_seconds: err.retryAfterSeconds } : {}),
        ...(err.attemptsLeft != null ? { attempts_left: err.attemptsLeft } : {}),
      });
    }
    console.error('[lg.receiptCode] verify error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

export async function postRenewReceiptCode(req, res) {
  noStore(res);
  try {
    const result = await renewReceiptCode(req.params.instanceId, req.customer.customerId);
    return res.status(200).json({ receipt_code: { state: result.state, code: result.code, can_renew: true } });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.code });
    console.error('[lg.receiptCode] renew error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
