/**
 * controllers/lg.contactConsent.controller.js
 *
 * Haarlem pilot "Voor jou" (workstreams D + E). Customer side of the verified redeemer and Q04 contact permission:
 *
 *   POST /api/lg/me/gifts/:instanceId/redemption-confirmed   owner's device saw the redemption (proof rule) + Q04 offer
 *   POST /api/lg/me/gifts/:instanceId/contact-question        { action: skipped | refused }
 *   POST /api/lg/me/gifts/:instanceId/contact-consent         { email, frequency, consent: true, locale, session_id }
 *   POST /api/lg/reveal/:secure_token/redemption-confirmed    same three through the Gift link (requireGiftLinkAccess)
 *   POST /api/lg/reveal/:secure_token/contact-question
 *   POST /api/lg/reveal/:secure_token/contact-consent
 *   POST /api/lg/contact-consents/confirm                     { token }  verification link, no login
 *   GET  /api/lg/contact-consents/unsubscribe?token=          business name before confirming, no login
 *   POST /api/lg/contact-consents/unsubscribe                 { token }  secure no-login unsubscribe
 *   GET  /api/lg/me/contact-consents                          Contactvoorkeuren
 *   PATCH /api/lg/me/contact-consents/:id                     { frequency }
 *   POST /api/lg/me/contact-consents/:id/withdraw
 *   POST /api/lg/me/contact-consents/:id/resubscribe          { frequency, consent: true, locale }
 * See services/lg.redeemerProof.service.js and services/lg.contactConsent.service.js for the rules.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { getOptionalCustomer } from '../middleware/requireCustomerAuth.js';
import { isSenderView, loadInstanceByToken, loadInstanceForOwner, recentSuccessfulRedemptions, stampVerifiedRedeemer } from '../services/lg.redeemerProof.service.js';
import {
  changeMyFrequency, confirmConsent, getQ04Offer, getUnsubscribeInfo, listMyConsents, recordQ04Answer, requestConsentAfterRedemption,
  resubscribeMine, touchConsentActivity, unsubscribeByToken, withdrawMine,
} from '../services/lg.contactConsent.service.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ERROR_STATUS = { not_found: 404, invalid: 404, expired: 410, no_recent_redemption: 409, unavailable: 503 };

async function accountEmailVerified(customerId) {
  try {
    const { data } = await supabaseAdmin.auth.admin.getUserById(customerId);
    return !!data?.user?.email_confirmed_at;
  } catch {
    return false;
  }
}

function fail(res, err, where) {
  console.error(`[lg.contactConsent] ${where} error:`, err);
  return res.status(500).json({ error: 'Internal server error' });
}

function send(res, result) {
  res.set('Cache-Control', 'no-store');
  if (result?.error) return res.status(ERROR_STATUS[result.error] ?? 400).json({ error: result.error, code: result.error });
  return res.status(200).json(result);
}

/** The signed-in owner's Gift by instance id. */
async function viaOwner(req) {
  if (!UUID_RE.test(req.params.instanceId ?? '')) return { status: 404 };
  const customer = { id: req.customer.customerId, email: req.customer.email ?? null };
  const instance = await loadInstanceForOwner(req.params.instanceId, customer.id);
  return instance ? { instance, customer } : { status: 404 };
}

/** The Gift link holder (guest or signed in); never the sender, never a scheduled Gift. */
async function viaLink(req) {
  const instance = await loadInstanceByToken(req.params.secure_token);
  if (!instance || instance.status === 'scheduled') return { status: 404 };
  const viewer = await getOptionalCustomer(req);
  if (isSenderView(instance, viewer)) return { status: 403 };
  return { instance, customer: viewer };
}

const notFound = (res, status) => res.status(status).json(status === 403
  ? { error: 'Only the recipient can follow this Gift', code: 'not_holder' }
  : { error: 'Gift not found', code: 'not_found' });

const confirmed = (resolve) => async (req, res) => {
  try {
    const ctx = await resolve(req);
    if (!ctx.instance) return notFound(res, ctx.status);
    const stamped = await stampVerifiedRedeemer({ instance: ctx.instance, customerId: ctx.customer?.id ?? null });
    if (stamped.length) {
      const { rows } = await recentSuccessfulRedemptions(ctx.instance.id);
      await touchConsentActivity(ctx.customer.id, rows[0]?.location_id);
    }
    const q04 = await getQ04Offer({ customer: ctx.customer, instance: ctx.instance, sessionId: req.body?.session_id });
    return send(res, { verified: stamped.length > 0, q04 });
  } catch (err) {
    return fail(res, err, 'redemption-confirmed');
  }
};

const answered = (resolve) => async (req, res) => {
  try {
    const ctx = await resolve(req);
    if (!ctx.instance) return notFound(res, ctx.status);
    return send(res, await recordQ04Answer({ customer: ctx.customer, instance: ctx.instance, sessionId: req.body?.session_id, action: req.body?.action }));
  } catch (err) {
    return fail(res, err, 'contact-question');
  }
};

const consented = (resolve) => async (req, res) => {
  try {
    const ctx = await resolve(req);
    if (!ctx.instance) return notFound(res, ctx.status);
    const body = req.body ?? {};
    const verified = ctx.customer ? await accountEmailVerified(ctx.customer.id) : false;
    return send(res, await requestConsentAfterRedemption({
      customer: ctx.customer, accountEmailVerified: verified, instance: ctx.instance, sessionId: body.session_id,
      email: body.email, frequency: body.frequency, consentAccepted: body.consent === true, locale: body.locale,
    }));
  } catch (err) {
    return fail(res, err, 'contact-consent');
  }
};

export const postMyRedemptionConfirmed = confirmed(viaOwner);
export const postMyContactQuestion = answered(viaOwner);
export const postMyContactConsent = consented(viaOwner);
export const postRevealRedemptionConfirmed = confirmed(viaLink);
export const postRevealContactQuestion = answered(viaLink);
export const postRevealContactConsent = consented(viaLink);

export async function postConfirmConsent(req, res) {
  try { return send(res, await confirmConsent(req.body?.token)); } catch (err) { return fail(res, err, 'confirm'); }
}

export async function getUnsubscribe(req, res) {
  try { return send(res, await getUnsubscribeInfo(req.query?.token)); } catch (err) { return fail(res, err, 'unsubscribe-info'); }
}

export async function postUnsubscribe(req, res) {
  try { return send(res, await unsubscribeByToken(req.body?.token)); } catch (err) { return fail(res, err, 'unsubscribe'); }
}

export async function getMyContactConsents(req, res) {
  try { return send(res, await listMyConsents(req.customer.customerId)); } catch (err) { return fail(res, err, 'list'); }
}

export async function patchMyContactConsent(req, res) {
  try { return send(res, await changeMyFrequency(req.customer.customerId, req.params.consentId, req.body?.frequency)); } catch (err) { return fail(res, err, 'frequency'); }
}

export async function postWithdrawMyContactConsent(req, res) {
  try { return send(res, await withdrawMine(req.customer.customerId, req.params.consentId)); } catch (err) { return fail(res, err, 'withdraw'); }
}

export async function postResubscribeMyContactConsent(req, res) {
  try {
    const customer = { id: req.customer.customerId, email: req.customer.email ?? null };
    return send(res, await resubscribeMine({
      customer, accountEmailVerified: await accountEmailVerified(customer.id), consentId: req.params.consentId,
      frequency: req.body?.frequency, consentAccepted: req.body?.consent === true, locale: req.body?.locale,
    }));
  } catch (err) {
    return fail(res, err, 'resubscribe');
  }
}
