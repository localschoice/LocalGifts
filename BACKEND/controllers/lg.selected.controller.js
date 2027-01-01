/**
 * controllers/lg.selected.controller.js - LocalGifts Selected · Haarlem 30 (client, 28 Dec 2026).
 * Public (no account): GET / POST /selected/:token, reached through the business site (business.localgifts.nl/selected/{token},
 * proxied by the Next.js app). Admin (requireAdmin): /api/admin/selected/*. See services/lg.selected.service.js.
 */
import * as svc from '../services/lg.selected.service.js';
import * as mail from '../services/lg.selected.mail.service.js';
import * as followUp from '../services/lg.selected.followup.service.js';
import { visitOverview } from '../services/lg.selected.visits.service.js';
import * as businesses from '../services/lg.selected.businesses.service.js';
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

// Every admin handler resolves the account's Selected access first (staff with 'assigned' access see only their businesses).
const withAccess = (fn) => async (req, res, next) => {
  try { return await fn(req, res, await svc.selectedAccess(req.admin)); }
  catch (err) { return next(err); }
};

export const adminList = withAccess(async (req, res, access) => res.status(200).json({
  invitations: await svc.listInvitations({ access }),
  default_days: svc.SELECTED_DEFAULT_DAYS,
  max_days: svc.SELECTED_MAX_DAYS,
  retention_days: svc.RETENTION_DAYS,
  mail: await mail.mailOverview({ access }),
  follow_ups: await followUp.followUpOverview({ access }),
  visits: await visitOverview({ canSee: (slug) => svc.canSee(access, slug) }),
  me: { manager: access.all },
}));

export const adminIssue = withAccess(async (req, res, access) => {
  const { days, is_test: isTest, replace } = req.body ?? {};
  const r = await svc.issueInvitation({ slug: req.params.slug, days: days ?? svc.SELECTED_DEFAULT_DAYS, isTest, replace, admin: req.admin, access });
  res.set('Cache-Control', 'no-store');
  return send(res, r);
});

export const adminRevoke = withAccess(async (req, res, access) => send(res, await svc.revokeInvitation({ id: req.params.id, admin: req.admin, access })));

export const adminPreview = withAccess(async (req, res, access) => {
  if (!svc.canSee(access, req.params.slug)) return res.status(403).json({ error: 'not_assigned' });
  const url = svc.previewLinkFor(req.params.slug, { offer: req.query.offer === '1' });
  if (!url) return res.status(404).json({ error: 'unknown_business' });
  res.set('Cache-Control', 'no-store');
  return res.status(200).json({ url });
});

// GET /selected/preview/:sig - the staff preview behind a signed, short-lived link (no submit script).
export async function getSelectedPreview(req, res, next) {
  try {
    const html = await svc.previewForSignedLink(req.params.sig);
    res.set(PAGE_HEADERS).type('html');
    return html ? res.status(200).send(html) : res.status(410).send(unavailable());
  } catch (err) { return next(err); }
}

export const adminReplies = withAccess(async (req, res, access) => res.status(200).json({
  replies: await svc.listReplies({ slug: req.query.slug || undefined, access }),
  contacts: await svc.listContacts({ slug: req.query.slug || undefined, access }),
}));

export const adminUpdateReply = withAccess(async (req, res, access) => {
  const { status, staff_note: staffNote } = req.body ?? {};
  return send(res, await svc.updateReply({ id: req.params.id, status, staffNote, admin: req.admin, access }));
});

export const adminDeleteTestData = withAccess(async (req, res, access) => send(res, await svc.deleteTestData({ access })));

// POST /api/admin/selected/:slug/offer - body { op: edit | talk | publish | hide, version, months? }.
export const adminChangeOffer = withAccess(async (req, res, access) => {
  const { op, version, months } = req.body ?? {};
  return send(res, await svc.changeOffer({ slug: req.params.slug, op, version, months, admin: req.admin, access }));
});

export const adminOfferHistory = withAccess(async (req, res, access) => send(res, await svc.offerHistory(req.params.slug, { access })));

// POST /api/admin/selected/:slug/contacts - a reply recorded by staff (phone call, email, visit, other).
export const adminRecordContact = withAccess(async (req, res, access) => send(res,
  await svc.recordContact({ slug: req.params.slug, body: req.body, access, admin: req.admin })));

// POST /api/admin/selected/:slug/erase-contacts - erase this business's contact details now.
export const adminEraseContacts = withAccess(async (req, res, access) => send(res, await svc.eraseContactsFor({ slug: req.params.slug, access })));

// GET /api/admin/selected-team, PUT /api/admin/selected-team/:adminId - managers only.
export const adminTeam = withAccess(async (req, res, access) => send(res, await svc.listTeam({ access })));

export const adminSetTeamMember = withAccess(async (req, res, access) => {
  const { access: level, slugs } = req.body ?? {};
  return send(res, await svc.setTeamMember({ adminId: req.params.adminId, level, slugs, access, admin: req.admin }));
});

// ─── Mailbeheer (client package 30 Dec 2026, migration 280): /api/admin/selected-mail/:slug ─────
// Errors carry a Dutch message for field checks and refused sends; a refused send also returns the updated editor state.
const sendMail = (res, r) => {
  res.set('Cache-Control', 'no-store');
  if (r.ok !== false) return res.status(200).json(r);
  return res.status(r.status).json({ error: r.error, ...(r.message ? { message: r.message } : {}), ...(r.mail ? { mail: r.mail } : {}) });
};
const int = (v) => (typeof v === 'number' ? v : Number.NaN);

export const adminMailLoad = withAccess(async (req, res, access) => sendMail(res, await mail.loadMail(req.params.slug, { access })));

export const adminMailSave = withAccess(async (req, res, access) => {
  const { version, values } = req.body ?? {};
  return sendMail(res, await mail.saveMail({ slug: req.params.slug, version: int(version), values, admin: req.admin, access }));
});

export const adminMailPreview = withAccess(async (req, res, access) => sendMail(res,
  await mail.previewMail({ slug: req.params.slug, values: req.body?.values, access })));

export const adminMailPagePreview = withAccess(async (req, res, access) => sendMail(res,
  await mail.pagePreviewLink({ slug: req.params.slug, version: Number(req.query.version ?? 0), access })));

export const adminMailSend = withAccess(async (req, res, access) => {
  const { version, is_test: isTest, replace, days } = req.body ?? {};
  return sendMail(res, await mail.sendMail({
    slug: req.params.slug, version: int(version), isTest: isTest === true, replace: replace === true,
    days: days ?? svc.SELECTED_DEFAULT_DAYS, admin: req.admin, access,
  }));
});

export const adminMailReconcile = withAccess(async (req, res, access) => {
  const { version, outcome } = req.body ?? {};
  return sendMail(res, await mail.reconcileMail({ slug: req.params.slug, version: int(version), outcome, admin: req.admin, access }));
});

// ─── Follow-up emails with the same personal link (client, 1 Jan 2027, migration 281): /api/admin/selected-mail/:slug/follow-up ─────
const sendFollowUp = (res, r) => {
  res.set('Cache-Control', 'no-store');
  if (r.ok !== false) return res.status(200).json(r);
  return res.status(r.status).json({ error: r.error, ...(r.field ? { field: r.field } : {}), ...(r.message ? { message: r.message } : {}), ...(r.state ? { state: r.state } : {}) });
};

export const adminFollowUpState = withAccess(async (req, res, access) => sendFollowUp(res, await followUp.followUpState({ slug: req.params.slug, access })));

export const adminFollowUpPreview = withAccess(async (req, res, access) => {
  const { subject, body } = req.body ?? {};
  return sendFollowUp(res, await followUp.previewFollowUp({ slug: req.params.slug, subject, body, access }));
});

export const adminFollowUpSend = withAccess(async (req, res, access) => {
  const { mail_version: mailVersion, subject, body, to } = req.body ?? {};
  return sendFollowUp(res, await followUp.sendFollowUp({ slug: req.params.slug, mailVersion: int(mailVersion), subject, body, to: to ?? '', admin: req.admin, access }));
});

export const adminFollowUpReconcile = withAccess(async (req, res, access) => {
  const { id, outcome } = req.body ?? {};
  return sendFollowUp(res, await followUp.reconcileFollowUp({ slug: req.params.slug, id, outcome, admin: req.admin, access }));
});

// ─── Businesses: add, edit, replace, remove, restore (client, 1 Jan 2027, migration 283): /api/admin/selected-businesses ───────────
const sendBusinesses = (res, r) => {
  res.set('Cache-Control', 'no-store');
  if (r.ok !== false) return res.status(200).json(r);
  return res.status(r.status).json({ error: r.error, ...(r.field ? { field: r.field } : {}), ...(r.message ? { message: r.message } : {}) });
};

export const adminBusinesses = withAccess(async (req, res, access) => sendBusinesses(res, await businesses.listBusinesses({ access })));

export const adminChangeBusiness = withAccess(async (req, res, access) => {
  const { op, slug, version, based_on: basedOn, months, ...fields } = req.body ?? {};
  return sendBusinesses(res, await businesses.changeBusiness({
    op, slug: typeof slug === 'string' ? slug : null, version: int(version), fields, basedOn: typeof basedOn === 'string' ? basedOn : null,
    months: int(months), admin: req.admin, access,
  }));
});
