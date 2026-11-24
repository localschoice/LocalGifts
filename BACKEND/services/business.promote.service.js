/**
 * services/business.promote.service.js
 *
 * Business Promote & Sales Pack — "1 permanent LocalGifts link + 1
 * permanent QR" (client brief). No new table: the location's own `id`
 * already IS the permanent identifier (`/place/:locationId` never
 * changes), so there's nothing to persist — the QR is generated fresh on
 * every request from that same id (see lib/qr.js's own doc comment).
 */
import { generateBusinessPromoteQRDataUrl } from '../lib/qr.js';

export async function getPromote(location) {
  const { url, dataUrl } = await generateBusinessPromoteQRDataUrl(location.id);
  return {
    businessName: location.name,
    url,
    qrCodeDataUrl: dataUrl,
  };
}
