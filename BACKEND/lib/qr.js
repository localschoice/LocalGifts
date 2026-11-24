/**
 * lib/qr.js
 *
 * QR code generation utility for Locals Choice passes.
 *
 * ⚠️  IMPORTANT — URL encoding rules:
 *   ✅  Encodes: APP_URL + '/api/validate/' + pass_id  (PUBLIC — scanned by venue staff)
 *   ❌  Never encodes: APP_URL + '/pass/' + secure_token (PRIVATE — for customer only)
 *
 * These two URLs serve completely different purposes:
 *   /api/validate/:pass_id  → venue staff scan this QR to check pass validity
 *   /pass/:secure_token     → customer-only deep link to view their pass details
 */

import QRCode from 'qrcode';

/**
 * Generates a PNG QR code buffer encoding the public validation URL.
 *
 * @param {string} pass_id - The public pass identifier (nanoid 12-char)
 * @returns {Promise<Buffer>} PNG image buffer ready to be sent or stored
 * @throws {Error} If APP_URL is not configured or QR generation fails
 */
/**
 * Generates a PNG QR code buffer for a vendor location's claim URL.
 * The QR is displayed at the venue — customers scan it to claim benefits.
 *
 * @param {string} scan_token - locations.scan_token (64-char hex)
 * @returns {Promise<Buffer>} PNG image buffer
 */
export async function generateLocationClaimQRBuffer(scan_token) {
  if (!scan_token) throw new Error('generateLocationClaimQRBuffer: scan_token is required');

  const frontendUrl = process.env.FRONTEND_URL;
  if (!frontendUrl) throw new Error('generateLocationClaimQRBuffer: FRONTEND_URL is not set');

  const claimUrl = `${frontendUrl}/claim/${scan_token}`;

  return QRCode.toBuffer(claimUrl, {
    type: 'png',
    width: 400,
    margin: 2,
    errorCorrectionLevel: 'M',
  });
}

/**
 * Generates a PNG QR code buffer for a Localgifts gift instance.
 * Encodes the Gift's redemption credential, never the secure_token: the opaque redemption_token, or gift_id_public for a Gift issued
 * before Voucher 1.0 (see lg.voucher.service.js:qrCredential). Staff scan this at the venue to look up + redeem the gift.
 *
 * @param {string} credential
 * @returns {Promise<Buffer>} PNG image buffer
 */
export async function generateLgGiftQRBuffer(credential) {
  if (!credential) throw new Error('generateLgGiftQRBuffer: credential is required');

  // Direct user bug fix (2026-09-15) — this file is otherwise LC-only (see
  // header comment), and this LG function was bolted on inheriting the
  // LC-only FRONTEND_URL env var by mistake — encodes an LG redemption path
  // but pointed staff scanning it at the wrong app (Locals Choice instead
  // of LocalGifts). LG_FRONTEND_URL is LocalGifts' own frontend URL.
  const frontendUrl = process.env.LG_FRONTEND_URL;
  if (!frontendUrl) throw new Error('generateLgGiftQRBuffer: LG_FRONTEND_URL is not set');

  const redeemUrl = `${frontendUrl}/gifts/redeem/${credential}`;

  return QRCode.toBuffer(redeemUrl, {
    type: 'png',
    width: 400,
    margin: 2,
    errorCorrectionLevel: 'M',
  });
}

/**
 * Business Promote & Sales Pack — generates the ONE permanent QR for a
 * business's public LocalGifts page (encodes `/place/:locationId`, the
 * real customer-facing page — see `local-gifts/src/app/(customer)/place/
 * [id]/page.js`). Deterministic from `locationId` alone: never stored,
 * regenerated on every request, and never changes when Gifts are added/
 * removed/published (per the feature's own "one permanent QR" rule) since
 * it encodes only the location id, nothing Gift-related.
 *
 * Returns a data URL (not a Buffer, unlike the functions above) — the
 * frontend embeds this directly in an <img src>, both for the plain
 * "Download QR" action and inside the reusable marketing template
 * (print card / social post / story), with no separate binary endpoint
 * needed.
 *
 * @param {string} locationId
 * @returns {Promise<{ url: string, dataUrl: string }>}
 */
export async function generateBusinessPromoteQRDataUrl(locationId) {
  if (!locationId) throw new Error('generateBusinessPromoteQRDataUrl: locationId is required');

  const frontendUrl = process.env.LG_FRONTEND_URL;
  if (!frontendUrl) throw new Error('generateBusinessPromoteQRDataUrl: LG_FRONTEND_URL is not set');

  const url = `${frontendUrl}/place/${locationId}`;

  // Wider than the other QRs here (600 vs 400) — this one gets embedded in
  // a print-ready A5 PDF, not just displayed on-screen, so it needs enough
  // resolution to stay crisp at print size.
  const dataUrl = await QRCode.toDataURL(url, {
    width: 600,
    margin: 2,
    errorCorrectionLevel: 'M',
  });

  return { url, dataUrl };
}

/**
 * "LG - Review 300926.pdf" §4 ("Day One") — "Use a real functional LG QR
 * in production where applicable, not the QR generated inside the
 * mock-up." The /business marketing landing page's Day One section shows
 * this QR with the caption "Give a local gift" (NL: "Geef een lokaal
 * cadeau") — pre-signup, so there's no specific business/location to
 * encode (unlike generateBusinessPromoteQRDataUrl above, which is always
 * tied to one real business's page). Encodes the real customer-facing
 * Discover entry point instead — a genuinely scannable, functional QR
 * matching the caption's own "give a local gift" intent, not a decorative
 * placeholder image.
 */
export async function generateMarketingQRDataUrl() {
  const frontendUrl = process.env.LG_FRONTEND_URL;
  if (!frontendUrl) throw new Error('generateMarketingQRDataUrl: LG_FRONTEND_URL is not set');

  const url = `${frontendUrl}/discover`;

  const dataUrl = await QRCode.toDataURL(url, {
    width: 400,
    margin: 2,
    errorCorrectionLevel: 'M',
  });

  return { url, dataUrl };
}

export async function generateQRBuffer(pass_id) {
  if (!pass_id) {
    throw new Error('generateQRBuffer: pass_id is required');
  }

  const frontendUrl = process.env.FRONTEND_URL;

  if (!frontendUrl) {
    throw new Error(
      'generateQRBuffer: FRONTEND_URL environment variable is not set'
    );
  }

  // ✅ Public validation URL — safe to embed in QR, scanned by venue staff
  const validationUrl = `${frontendUrl}/validate/${pass_id}`;

  const buffer = await QRCode.toBuffer(validationUrl, {
    type: 'png',
    width: 400,
    margin: 2,
    errorCorrectionLevel: 'M',
  });

  return buffer;
}
