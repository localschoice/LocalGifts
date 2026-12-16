/**
 * controllers/admin.selectedPartners.controller.js — Selected Partners, Admin endpoints (client brief 15 Dec 2026, V3).
 */
import { getPartnerOfferDetail, getFollowUpQueue, getSelectedPartnersReport, reportRowsToCsv } from '../services/admin.selectedPartners.service.js';
import { resendOfferEmail, getReminderSettings, saveReminderSettings } from '../services/selectedPartnerEmails.service.js';
import { computeOffer, OFFER_FREE_MONTHS } from '../services/selectedPartnerOffer.service.js';

const fail = (res, label, err) => {
  console.error(`[admin.selectedPartners] ${label}:`, err);
  return res.status(500).json({ error: 'Internal server error' });
};

// GET /api/admin/selected-partners/offers — the four offers with their exact amounts (one source for the Admin UI).
export function listOfferOptions(req, res) {
  return res.json({ offers: OFFER_FREE_MONTHS.map((m) => computeOffer(m)) });
}

// GET /api/admin/partners/:id/offer
export async function getPartnerOffer(req, res) {
  try { return res.json(await getPartnerOfferDetail(req.params.id)); } catch (err) { return fail(res, 'getPartnerOffer', err); }
}

// POST /api/admin/selected-partners/emails/:emailId/resend
export async function resendEmail(req, res) {
  try {
    const result = await resendOfferEmail(req.params.emailId, req.admin.sub);
    if (result.error === 'not_found') return res.status(404).json({ error: 'not_found' });
    if (result.error === 'in_progress') return res.status(409).json({ error: 'in_progress', message: 'This email is being sent right now.' });
    return res.json({ email: result.data });
  } catch (err) { return fail(res, 'resendEmail', err); }
}

// GET / PUT /api/admin/selected-partners/settings
export async function getSettings(req, res) {
  try { return res.json({ reminders: await getReminderSettings() }); } catch (err) { return fail(res, 'getSettings', err); }
}
export async function putSettings(req, res) {
  try { return res.json({ reminders: await saveReminderSettings(req.body?.reminders ?? req.body, req.admin.sub) }); } catch (err) { return fail(res, 'putSettings', err); }
}

// GET /api/admin/selected-partners/follow-up
export async function followUp(req, res) {
  try { return res.json({ items: await getFollowUpQueue({ includeTest: req.query.include_test === 'true' }) }); } catch (err) { return fail(res, 'followUp', err); }
}

// GET /api/admin/selected-partners/report[?format=csv]
export async function report(req, res) {
  try {
    const data = await getSelectedPartnersReport(req.query);
    if (req.query.format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="selected-partners.csv"');
      return res.send(reportRowsToCsv(data.rows));
    }
    return res.json(data);
  } catch (err) { return fail(res, 'report', err); }
}
