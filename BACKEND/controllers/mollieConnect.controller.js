/**
 * Mollie Connect (8 Dec 2026): business side (status, connect / create account, refresh, disconnect), the Mollie callback, and the
 * Admin read of a business's connection. Rules live in services/mollieConnect.service.js.
 */
import * as connect from '../services/mollieConnect.service.js';
import { LG_CANONICAL_ORIGIN } from '../lib/resolveFrontendUrl.js';

const sendError = (res, next, err) => (err?.status ? res.status(err.status).json({ error: err.code ?? err.message, code: err.code ?? err.message }) : next(err));
const ownerOnly = (req, res) => {
  if (req.partner.role === 'owner') return true;
  res.status(403).json({ error: 'owner_only', code: 'owner_only', message: 'Only the owner can link a Mollie account.' });
  return false;
};

/** Where the business lands after Mollie: its own Payments page, with the outcome. */
function backToApp(query) {
  const base = process.env.LG_FRONTEND_URL || LG_CANONICAL_ORIGIN;
  return `${base}/business/more/payments?${new URLSearchParams(query)}`;
}

export const getMollieStatus = async (req, res, next) => {
  try { res.json(await connect.getStatus(req.partner.partnerId)); } catch (err) { sendError(res, next, err); }
};

export const startMollieConnect = async (req, res, next) => {
  try {
    if (!ownerOnly(req, res)) return;
    const flow = req.body?.flow === 'create' ? 'create' : 'connect';
    res.json(await connect.startConnect(req.partner.partnerId, { flow, profileId: req.partner.profileId }));
  } catch (err) { sendError(res, next, err); }
};

export const syncMollieConnection = async (req, res, next) => {
  try { res.json(await connect.syncConnection(req.partner.partnerId)); } catch (err) { sendError(res, next, err); }
};

export const disconnectMollie = async (req, res, next) => {
  try {
    if (!ownerOnly(req, res)) return;
    res.json(await connect.disconnect(req.partner.partnerId));
  } catch (err) { sendError(res, next, err); }
};

/** GET /api/business/mollie/connect/callback - a browser redirect from Mollie (no LocalGifts session header), so it always redirects. */
export const mollieConnectCallback = async (req, res) => {
  try {
    const { code, state, error } = req.query;
    await connect.handleCallback({ code: code ? String(code) : null, state: state ? String(state) : null, error: error ? String(error) : null });
    return res.redirect(302, backToApp({ mollie: 'connected' }));
  } catch (err) {
    console.error('[mollieConnect] callback failed:', err.code ?? err.message);
    return res.redirect(302, backToApp({ mollie: 'error', reason: err.code ?? 'unknown' }));
  }
};

// ─── Admin ────────────────────────────────────────────────────────────────────

export const adminGetPartnerMollie = async (req, res, next) => {
  try { res.json(await connect.getStatus(req.params.id)); } catch (err) { sendError(res, next, err); }
};

export const adminSyncPartnerMollie = async (req, res, next) => {
  try { res.json(await connect.syncConnection(req.params.id)); } catch (err) { sendError(res, next, err); }
};
