/**
 * Home Delivery endpoints (migration 227, services/lg.homeDelivery.service.js).
 *   Public (giver):     GET  /api/lg/gifts/:id/delivery-check?pc4=1017
 *   Recipient (link):   GET  /api/lg/reveal/:secure_token/delivery
 *                       POST /api/lg/reveal/:secure_token/delivery
 *                       GET  /api/lg/reveal/:secure_token/delivery/address?postcode=&house_number=
 *   Business:           GET|PUT /api/business/locations/:locationId/lg/delivery-settings
 *                       GET  /api/business/locations/:locationId/lg/delivery-requests
 *                       GET  /api/business/locations/:locationId/lg/delivery-requests/:requestId   (A4 order detail)
 *                       POST /api/business/locations/:locationId/lg/delivery-requests/:requestId/respond  (A4 transitions)
 *                       GET  /api/business/locations/:locationId/lg/sales/:instanceId/delivery
 */
import * as delivery from '../services/lg.homeDelivery.service.js';
import { assertOwnedLocation } from '../services/business.lg.service.js';
import '../services/lg.deliveryNotify.service.js'; // A4 order emails (registers the transition listener)

const TOKEN_RE = /^[a-f0-9]{32,128}$/i;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(res, next, error) {
  if (error?.status && error.status < 500) return res.status(error.status).json({ error: error.code ?? 'error', message: error.message });
  if (error?.status === 503) return res.status(503).json({ error: error.code, message: error.message });
  return next(error);
}

// ─── Giver ──────────────────────────────────────────────────────────────────

export async function checkGiftPc4(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'not_found' });
    return res.json(await delivery.checkGiftPc4(req.params.id, req.query.pc4));
  } catch (error) {
    return fail(res, next, error);
  }
}

// ─── Recipient ──────────────────────────────────────────────────────────────

export async function getRecipientDelivery(req, res, next) {
  try {
    if (!TOKEN_RE.test(req.params.secure_token)) return res.status(404).json({ error: 'not_found' });
    const data = await delivery.getDeliveryForToken(req.params.secure_token);
    res.set('Cache-Control', 'no-store');
    return res.json({ delivery: data });
  } catch (error) {
    return fail(res, next, error);
  }
}

export async function createRecipientRequest(req, res, next) {
  try {
    if (!TOKEN_RE.test(req.params.secure_token)) return res.status(404).json({ error: 'not_found' });
    // Street / city come from the Dutch address register when possible (the recipient may also type them).
    const body = { ...req.body };
    if (!body.street || !body.city) {
      const found = await delivery.lookupAddress(body.postcode, body.house_number);
      if (found) { body.street = body.street || found.street; body.city = body.city || found.city; }
    }
    const { request } = await delivery.createRequestForToken(req.params.secure_token, body);
    return res.status(201).json({ request });
  } catch (error) {
    return fail(res, next, error);
  }
}

/** Answer 14: the recipient cancels a request that still waits for the restaurant. */
export async function cancelRecipientRequest(req, res, next) {
  try {
    if (!TOKEN_RE.test(req.params.secure_token)) return res.status(404).json({ error: 'not_found' });
    const request = await delivery.cancelRequestForToken(req.params.secure_token, req.body ?? {});
    return res.json({ request });
  } catch (error) {
    if (error?.code === 'contact_business') return res.status(409).json({ error: 'contact_business', message: error.message, phone: error.phone ?? null });
    return fail(res, next, error);
  }
}

export async function lookupRecipientAddress(req, res, next) {
  try {
    if (!TOKEN_RE.test(req.params.secure_token)) return res.status(404).json({ error: 'not_found' });
    return res.json({ address: await delivery.lookupAddress(req.query.postcode, req.query.house_number) });
  } catch (error) {
    return fail(res, next, error);
  }
}

// ─── Business ───────────────────────────────────────────────────────────────

async function ownedLocation(req, res) {
  const location = await assertOwnedLocation(req.params.locationId, req.partner.partnerId);
  if (!location) { res.status(404).json({ error: 'location_not_found' }); return null; }
  return location;
}

export async function getSettings(req, res, next) {
  try {
    if (!(await ownedLocation(req, res))) return undefined;
    const settings = await delivery.getDeliverySettings(req.params.locationId);
    return res.json({ available: settings !== null, settings });
  } catch (error) {
    return fail(res, next, error);
  }
}

export async function putSettings(req, res, next) {
  try {
    if (!['owner', 'manager'].includes(req.partner.role)) return res.status(403).json({ error: 'owner_or_manager_only' });
    if (!(await ownedLocation(req, res))) return undefined;
    return res.json({ available: true, settings: await delivery.saveDeliverySettings(req.params.locationId, req.body) });
  } catch (error) {
    return fail(res, next, error);
  }
}

export async function listRequests(req, res, next) {
  try {
    if (!(await ownedLocation(req, res))) return undefined;
    res.set('Cache-Control', 'no-store');
    const filter = ['open', 'history', 'all'].includes(req.query.filter) ? req.query.filter : 'all';
    return res.json({ requests: await delivery.listRequestsForLocation(req.params.locationId, { filter }), server_now: new Date().toISOString() });
  } catch (error) {
    return fail(res, next, error);
  }
}

export async function getSaleDelivery(req, res, next) {
  try {
    if (!(await ownedLocation(req, res))) return undefined;
    res.set('Cache-Control', 'no-store');
    return res.json({ ...(await delivery.getRequestsForInstance(req.params.instanceId, req.params.locationId)), server_now: new Date().toISOString() });
  } catch (error) {
    return fail(res, next, error);
  }
}

export async function respond(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.requestId)) return res.status(404).json({ error: 'not_found' });
    if (!(await ownedLocation(req, res))) return undefined;
    const request = await delivery.transitionRequest(req.params.requestId, req.params.locationId, req.body ?? {}, req.partner.profileId ?? null);
    return res.json({ request });
  } catch (error) {
    return fail(res, next, error);
  }
}

export async function getRequest(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.requestId)) return res.status(404).json({ error: 'not_found' });
    if (!(await ownedLocation(req, res))) return undefined;
    const request = await delivery.getRequestForLocation(req.params.requestId, req.params.locationId);
    if (!request) return res.status(404).json({ error: 'not_found' });
    res.set('Cache-Control', 'no-store');
    return res.json({ request, server_now: new Date().toISOString() });
  } catch (error) {
    return fail(res, next, error);
  }
}
