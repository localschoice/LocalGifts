/**
 * controllers/siteContent.controller.js - client brief 31 Dec 2026. Admin (requireAdmin):
 *   GET / PUT /api/admin/site-contact          body { value: { email, phone, address, website } }
 *   GET / PUT /api/admin/selected-page-texts   body { value: { plural: {...}, single: {...} } }
 * The public contact details ride along on GET /api/lg/website-phase (websitePhase.controller.js).
 */
import { getSiteContactAdmin, setSiteContact, getSelectedPageTextsAdmin, setSelectedPageTexts } from '../services/siteContent.service.js';
import { selectedAccess } from '../services/lg.selected.service.js';
import { DEFAULT_SITE_CONTACT, SITE_CONTACT_LIMITS } from '../lib/siteContact.js';
import { DEFAULT_PAGE_TEXTS, PAGE_TEXT_FIELDS } from '../lib/selected/pageTexts.js';

const send = (res, { ok, status, ...result }) => res.status(ok ? 200 : status).json(result);

export async function getAdminSiteContact(req, res, next) {
  try { return res.status(200).json({ ...(await getSiteContactAdmin()), defaults: DEFAULT_SITE_CONTACT, limits: SITE_CONTACT_LIMITS }); }
  catch (err) { return next(err); }
}

export async function putAdminSiteContact(req, res, next) {
  try { return send(res, await setSiteContact({ value: req.body?.value, admin: req.admin })); }
  catch (err) { return next(err); }
}

// The page texts apply to all 30 businesses, so only Selected managers (full access) may change them; staff may read them.
export async function getAdminSelectedPageTexts(req, res, next) {
  try {
    const access = await selectedAccess(req.admin);
    return res.status(200).json({ ...(await getSelectedPageTextsAdmin()), defaults: DEFAULT_PAGE_TEXTS, fields: PAGE_TEXT_FIELDS, can_edit: !!access?.all });
  } catch (err) { return next(err); }
}

export async function putAdminSelectedPageTexts(req, res, next) {
  try {
    const access = await selectedAccess(req.admin);
    if (!access?.all) return res.status(403).json({ error: 'manager_required' });
    return send(res, await setSelectedPageTexts({ value: req.body?.value, admin: req.admin }));
  } catch (err) { return next(err); }
}
