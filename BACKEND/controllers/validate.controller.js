/**
 * controllers/validate.controller.js
 *
 * Handles GET /api/validate/:pass_id
 *
 * This is the PUBLIC endpoint encoded in every customer QR code.
 * It is called by venue staff scanning a QR — no authentication required.
 *
 * ⚠️  Rules:
 *   - Always return HTTP 200 — the scanning UI reads JSON, not status codes.
 *   - Never expose: secure_token, customer email, payment info, or internal IDs.
 *   - Always log the scan to scan_logs, even for invalid/expired passes.
 *   - Compute status live — never trust the stored enum.
 *   - Use Europe/Amsterdam for all timezone-aware comparisons.
 */

import { toZonedTime } from 'date-fns-tz';
import { format } from 'date-fns';
import { getPassById, getLocationByScanToken, logScan } from '../services/validate.service.js';
import { recordValidActivity } from '../services/engagement.service.js';
import { ACTIVITY_SOURCE } from '../constants/engagement.js';

// ─── Constants ────────────────────────────────────────────────────────────────

const TIMEZONE = 'Europe/Amsterdam';

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Computes the live pass status in the Europe/Amsterdam timezone.
 * Never trusts the stored DB status except for the 'invalid' (revoked) case.
 *
 * @param {string} storedStatus  - Value from passes.status column
 * @param {Date}   expirationDate - UTC Date parsed from expiration_date
 * @returns {'Active'|'Expired'|'Invalid'}
 */
function computeLiveStatus(storedStatus, expirationDate) {
  // Manually revoked or refunded passes
  if (storedStatus === 'invalid') return 'Invalid';

  // Compare now() in Amsterdam timezone against expiry
  const nowUtc        = new Date();
  const nowAmsterdam  = toZonedTime(nowUtc, TIMEZONE);
  const expiryAmsterdam = toZonedTime(expirationDate, TIMEZONE);

  if (nowAmsterdam > expiryAmsterdam) return 'Expired';

  return 'Active';
}

/**
 * Builds the human-readable message for venue staff.
 *
 * @param {'Active'|'Expired'|'Invalid'} status
 * @param {Date} expirationDate
 * @returns {string}
 */
function buildMessage(status, expirationDate) {
  switch (status) {
    case 'Active':
      return 'Valid pass — entry permitted';

    case 'Expired': {
      const expiryZoned   = toZonedTime(expirationDate, TIMEZONE);
      const formattedDate = format(expiryZoned, 'dd MMM yyyy'); // e.g. "18 May 2026"
      return `Pass expired on ${formattedDate}`;
    }

    case 'Invalid':
      return 'Pass is not valid';

    default:
      return 'Unknown pass status';
  }
}

/**
 * Builds a short reason string for admin audit logs.
 * Returns null for valid (Active) scans.
 *
 * @param {'Active'|'Expired'|'Invalid'} status
 * @param {Date} expirationDate
 * @returns {string|null}
 */
function buildReason(status, expirationDate) {
  switch (status) {
    case 'Active':
      return null;
    case 'Expired': {
      const expiryZoned   = toZonedTime(expirationDate, TIMEZONE);
      const formattedDate = format(expiryZoned, 'dd MMM yyyy');
      return `Pass expired on ${formattedDate}`;
    }
    case 'Invalid':
      return 'Pass has been revoked';
    default:
      return 'Unknown status';
  }
}

/**
 * Parses the User-Agent string into a short human-readable label.
 * e.g. "iPhone / Safari", "Android / Chrome", "Desktop / Firefox"
 *
 * @param {string|undefined} ua
 * @returns {string}
 */
function parseDevice(ua) {
  if (!ua) return 'Unknown device';

  let os = 'Desktop';
  if (/iPhone/i.test(ua))       os = 'iPhone';
  else if (/iPad/i.test(ua))    os = 'iPad';
  else if (/Android/i.test(ua)) os = 'Android';

  let browser = 'Browser';
  if (/Edg\//i.test(ua))         browser = 'Edge';
  else if (/OPR\//i.test(ua))    browser = 'Opera';
  else if (/Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua)) browser = 'Safari';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';

  return `${os} / ${browser}`;
}

// ─── Controller ───────────────────────────────────────────────────────────────

/**
 * GET /api/validate/:pass_id
 *
 * Optional query param:
 *   loc  — scan_token of the location (sent by the /scan/[token] frontend page)
 *           Resolves to location_id + vendor_id in the scan log.
 *
 * Always returns HTTP 200. The `valid` boolean is what the scanning UI uses.
 */
export async function validatePass(req, res) {
  const { pass_id } = req.params;
  const { loc }     = req.query;

  // ── Resolve location context from scan_token (non-blocking) ──────────────
  const locationRow = await getLocationByScanToken(loc);
  const location_id = locationRow?.id         ?? null;
  const vendor_id   = locationRow?.partner_id ?? null;
  const device      = parseDevice(req.headers['user-agent']);

  // ── Pass not found — still 200, still log nothing (no uuid to log against) ─
  let pass;
  try {
    pass = await getPassById(pass_id);
  } catch (err) {
    console.error('[validate.controller] getPassById error:', err);
    return res.status(200).json({
      valid:   false,
      status:  'Invalid',
      message: 'Pass is not valid',
    });
  }

  if (!pass) {
    return res.status(200).json({
      valid:   false,
      status:  'Invalid',
      reason:  'Pass not found',
      message: 'Pass is not valid',
    });
  }

  // ── Compute live status ───────────────────────────────────────────────────
  const expirationDate = new Date(pass.expiration_date);
  const liveStatus     = computeLiveStatus(pass.status, expirationDate);
  const isValid        = liveStatus === 'Active';
  const message        = buildMessage(liveStatus, expirationDate);

  // ── Log the scan (fire-and-forget — never block the response) ────────────
  // A genuinely valid pass scan (result='Active') with both location_id and
  // customer_id present is a verified 'check_in' activity for the Member x
  // Location engagement engine (Module D) — anonymous scans with no location
  // context don't qualify. Chained off the scan_logs insert (needs its id as
  // source_ref_id) rather than awaited — still never blocks the response.
  logScan(pass.id, {
    result:         liveStatus,
    pass_public_id: pass.pass_id,
    pass_type:      pass.pass_type,
    customer_name:  pass.customer_name ?? null,
    customer_id:    pass.customer_id   ?? null,
    reason:         buildReason(liveStatus, expirationDate),
    location_id,
    vendor_id,
    device,
  }).then((scanLogId) => {
    if (!scanLogId || liveStatus !== 'Active' || !location_id || !pass.customer_id) return;
    return recordValidActivity({
      customerId: pass.customer_id,
      locationId: location_id,
      source: ACTIVITY_SOURCE.CHECK_IN,
      sourceRefId: scanLogId,
      occurredAt: new Date().toISOString(),
    });
  }).catch((err) => {
    console.error('[validate.controller] recordValidActivity error (silent):', err.message);
  });

  // ── Respond — no private fields ───────────────────────────────────────────
  return res.status(200).json({
    valid:           isValid,
    status:          liveStatus,
    pass_id:         pass.pass_id,
    pass_type:       pass.pass_type,
    customer_name:   pass.customer_name,
    activation_date: pass.activation_date,
    expiration_date: pass.expiration_date,
    message,
  });
}
