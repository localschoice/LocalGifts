/**
 * controllers/lg.comingSoon.controller.js - Review #30. Public: POST /api/lg/early-access, GET /api/lg/early-access/unsubscribe,
 * POST /api/lg/local-tips. Admin: list / CSV export / tip status. See services/lg.comingSoon.service.js.
 */
import {
  addEarlyAccessSignup, unsubscribeEarlyAccess, addLocalTip,
  listEarlyAccess, exportEarlyAccessCsv, listLocalTips, setLocalTipStatus,
} from '../services/lg.comingSoon.service.js';

const fail = (res, err, what) => {
  console.error(`[comingSoon] ${what} error:`, err?.message);
  return res.status(500).json({ status: 'error', message: 'Something went wrong. Please try again.' });
};

export async function postEarlyAccess(req, res) {
  try {
    const { email, first_name, locale, consent, website } = req.body ?? {};
    // honeypot: a bot fills the hidden "website" field - pretend it worked
    if (typeof website === 'string' && website.trim() !== '') return res.status(200).json({ status: 'success' });
    const result = await addEarlyAccessSignup({ email, firstName: first_name, locale, consent });
    if (!result.ok) return res.status(400).json({ status: 'error', errors: result.errors });
    // A repeat sign-up is told so (the person asked for a clear "you are already on the list" message).
    if (result.alreadyOnList) return res.status(200).json({ status: 'already_subscribed' });
    // email_sent is true only when the email service accepted the confirmation, so the page never claims an email that was not sent.
    return res.status(201).json({ status: 'success', email_sent: result.emailSent === true });
  } catch (err) { return fail(res, err, 'postEarlyAccess'); }
}

export async function getEarlyAccessUnsubscribe(req, res) {
  try {
    const result = await unsubscribeEarlyAccess(req.query.token);
    if (!result.ok) return res.status(404).json({ status: 'error', message: 'Invalid link' });
    return res.status(200).json({ status: 'success', locale: result.locale });
  } catch (err) { return fail(res, err, 'unsubscribe'); }
}

export async function postLocalTip(req, res) {
  try {
    const { business_name, city, category, reason, website_or_social, email, locale, website, google_place_id, address } = req.body ?? {};
    if (typeof website === 'string' && website.trim() !== '') return res.status(200).json({ status: 'success' });
    const result = await addLocalTip({ businessName: business_name, city, category, reason, website: website_or_social, email, locale, googlePlaceId: google_place_id, address });
    if (!result.ok) return res.status(400).json({ status: 'error', errors: result.errors });
    return res.status(201).json({ status: 'success' });
  } catch (err) { return fail(res, err, 'postLocalTip'); }
}

export async function adminListEarlyAccess(req, res) {
  try { return res.status(200).json(await listEarlyAccess({ search: req.query.search, limit: req.query.limit })); }
  catch (err) { return fail(res, err, 'adminListEarlyAccess'); }
}

export async function adminExportEarlyAccess(req, res) {
  try {
    const csv = await exportEarlyAccessCsv();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="early-access-${new Date().toISOString().slice(0, 10)}.csv"`);
    return res.status(200).send(`﻿${csv}`);
  } catch (err) { return fail(res, err, 'adminExportEarlyAccess'); }
}

export async function adminListLocalTips(req, res) {
  try { return res.status(200).json({ rows: await listLocalTips() }); }
  catch (err) { return fail(res, err, 'adminListLocalTips'); }
}

export async function adminSetLocalTipStatus(req, res) {
  try {
    const result = await setLocalTipStatus(req.params.id, req.body?.status);
    if (!result.ok) return res.status(400).json({ status: 'error', message: 'Could not update' });
    return res.status(200).json({ status: 'success' });
  } catch (err) { return fail(res, err, 'adminSetLocalTipStatus'); }
}
