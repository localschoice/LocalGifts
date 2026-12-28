/**
 * controllers/lg.selected.controller.js - LocalGifts Selected · Haarlem 30 (client, 28 Dec 2026).
 * Public (no account): GET / POST /selected/:token, reached through the business site (business.localgifts.nl/selected/{token},
 * proxied by the Next.js app). Admin (requireAdmin): /api/admin/selected/*. See services/lg.selected.service.js.
 */
import * as svc from '../services/lg.selected.service.js';
import { unavailablePage as unavailable } from '../lib/selected/render.js';

const PAGE_HEADERS = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
};

const allowedOrigins = () => {
  const list = [process.env.SELECTED_ORIGIN, process.env.LG_BUSINESS_APP_URL].filter(Boolean).map((o) => o.replace(/\/+$/, ''));
  if (process.env.NODE_ENV !== 'production') list.push('http://localhost:3000');
  return list;
};

export async function getSelectedPage(req, res, next) {
  try {
    const { status, html } = await svc.pageForToken(req.params.token, { ip: req.ip });
    res.set(PAGE_HEADERS).type('html');
    return res.status(status).send(html);
  } catch (err) { return next(err); }
}

export async function postSelectedReply(req, res, next) {
  try {
    res.set(PAGE_HEADERS);
    const origin = req.get('origin');
    if (!origin || !allowedOrigins().includes(origin) || !req.is('application/json')) return res.status(403).json({ message: 'Ongeldig verzoek.' });
    if (!req.body || typeof req.body !== 'object' || JSON.stringify(req.body).length > 32768) return res.status(400).json({ message: 'Verkort je reactie of controleer de invoer.' });
    const { status, body } = await svc.submitForToken(req.params.token, { requestId: req.get('idempotency-key'), body: req.body, ip: req.ip });
    return res.status(status).json(body);
  } catch (err) { return next(err); }
}

const send = (res, r) => (r.ok === false ? res.status(r.status).json({ error: r.error }) : res.status(200).json(r));

export async function adminList(req, res, next) {
  try { return res.status(200).json({ invitations: await svc.listInvitations(), default_days: svc.SELECTED_DEFAULT_DAYS, max_days: svc.SELECTED_MAX_DAYS }); }
  catch (err) { return next(err); }
}

export async function adminIssue(req, res, next) {
  try {
    const { days, is_test: isTest, replace } = req.body ?? {};
    const r = await svc.issueInvitation({ slug: req.params.slug, days: days ?? svc.SELECTED_DEFAULT_DAYS, isTest, replace, admin: req.admin });
    res.set('Cache-Control', 'no-store');
    return send(res, r);
  } catch (err) { return next(err); }
}

export async function adminRevoke(req, res, next) {
  try { return send(res, await svc.revokeInvitation({ id: req.params.id, admin: req.admin })); }
  catch (err) { return next(err); }
}

export async function adminPreview(req, res, next) {
  try {
    const url = svc.previewLinkFor(req.params.slug, { offer: req.query.offer === '1' });
    if (!url) return res.status(404).json({ error: 'unknown_business' });
    res.set('Cache-Control', 'no-store');
    return res.status(200).json({ url });
  } catch (err) { return next(err); }
}

// GET /selected/preview/:sig - the staff preview behind a signed, short-lived link (no submit script).
export async function getSelectedPreview(req, res, next) {
  try {
    const html = await svc.previewForSignedLink(req.params.sig);
    res.set(PAGE_HEADERS).type('html');
    return html ? res.status(200).send(html) : res.status(410).send(unavailable());
  } catch (err) { return next(err); }
}

export async function adminReplies(req, res, next) {
  try { return res.status(200).json({ replies: await svc.listReplies({ slug: req.query.slug || undefined }) }); }
  catch (err) { return next(err); }
}

export async function adminUpdateReply(req, res, next) {
  try {
    const { status, staff_note: staffNote } = req.body ?? {};
    return send(res, await svc.updateReply({ id: req.params.id, status, staffNote, admin: req.admin }));
  } catch (err) { return next(err); }
}

export async function adminDeleteTestData(req, res, next) {
  try { return res.status(200).json(await svc.deleteTestData()); }
  catch (err) { return next(err); }
}

// POST /api/admin/selected/:slug/offer - body { op: edit | talk | publish | hide, version, months? }.
export async function adminChangeOffer(req, res, next) {
  try {
    const { op, version, months } = req.body ?? {};
    return send(res, await svc.changeOffer({ slug: req.params.slug, op, version, months, admin: req.admin }));
  } catch (err) { return next(err); }
}

export async function adminOfferHistory(req, res, next) {
  try { return send(res, await svc.offerHistory(req.params.slug)); }
  catch (err) { return next(err); }
}
