/**
 * controllers/pass.controller.js
 *
 * Handles GET /api/pass/:secure_token — the private My Pass endpoint.
 *
 * This route is accessed by the customer from the link in their confirmation
 * email. Access is controlled entirely by the secure_token being unguessable —
 * no login required.
 *
 * ⚠️  Never include in the response:
 *     secure_token, internal uuid id, customer password_hash,
 *     payment details, referred_by_pass_id, or any other internal field.
 */

import { toZonedTime } from 'date-fns-tz';
import { getPassByToken, getReferralStats } from '../services/pass.service.js';
import { generateQRBuffer } from '../lib/qr.js';
import {
  VALID_PASS_TYPES,
  PASS_PRICES_CENTS,
  PASS_TYPE_LABELS,
} from '../constants/passes.js';

// ─── Constants ────────────────────────────────────────────────────────────────

const TIMEZONE = 'Europe/Amsterdam';

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Computes live pass status in the Europe/Amsterdam timezone.
 * Never trusts the stored DB enum except for the 'invalid' (revoked) case.
 *
 * @param {string} storedStatus   - passes.status from DB
 * @param {Date}   expirationDate - UTC Date parsed from expiration_date
 * @returns {'Active'|'Expired'|'Invalid'}
 */
function computeLiveStatus(storedStatus, expirationDate) {
  if (storedStatus === 'invalid') return 'Invalid';

  const nowAmsterdam    = toZonedTime(new Date(), TIMEZONE);
  const expiryAmsterdam = toZonedTime(expirationDate, TIMEZONE);

  if (nowAmsterdam > expiryAmsterdam) return 'Expired';
  return 'Active';
}

// ─── Controller ───────────────────────────────────────────────────────────────

/**
 * GET /api/pass/types
 *
 * Public endpoint — returns pass type, price, and label info sourced from
 * constants/passes.js. Single source of truth so the frontend never
 * hardcodes pass pricing separately from the backend.
 */
export function getPassTypes(req, res) {
  const types = VALID_PASS_TYPES.map((pass_type) => ({
    pass_type,
    label: PASS_TYPE_LABELS[pass_type],
    price_cents: PASS_PRICES_CENTS[pass_type],
  }));

  return res.status(200).json({ pass_types: types });
}

/**
 * GET /api/pass/:secure_token
 *
 * Returns the full My Pass payload for the customer:
 * pass details, live status, QR code as base64 data URI, and referral stats.
 */
export async function getPass(req, res) {
  try {
    const { token } = req.params;

    // ── 1. Look up pass by secure_token ──────────────────────────────────────
    const pass = await getPassByToken(token);

    if (!pass) {
      return res.status(404).json({ error: 'Pass not found' });
    }

    // ── 2. Compute live status (Amsterdam TZ) ────────────────────────────────
    const expirationDate = new Date(pass.expiration_date);
    const liveStatus     = computeLiveStatus(pass.status, expirationDate);

    // ── 3. Generate QR code as base64 data URI ───────────────────────────────
    // QR encodes the PUBLIC /api/validate/:pass_id URL — never the secure_token
    const qrBuffer       = await generateQRBuffer(pass.pass_id);
    const qrCodeBase64   = `data:image/png;base64,${qrBuffer.toString('base64')}`;

    // ── 4. Fetch referral stats from the referrals table ─────────────────────
    const { total_referrals, total_credit_cents } = await getReferralStats(pass.id);

    // ── 5. Respond — no private fields ───────────────────────────────────────
    return res.status(200).json({
      pass_type:          pass.pass_type,
      status:             liveStatus,
      activation_date:    pass.activation_date,
      expiration_date:    pass.expiration_date,
      referral_link:      pass.referral_link,
      total_referrals,
      total_credit_cents,
      qr_code_base64:     qrCodeBase64,
    });
  } catch (err) {
    console.error('[pass.controller] getPass error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
