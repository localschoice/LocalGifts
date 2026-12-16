/**
 * services/selectedPartnerOffer.service.js
 *
 * Selected Partners (client brief 15 Dec 2026, V3). Admin assigns one annual offer per business during the onboarding
 * review: Standard (0 free months, the existing EUR 99 flow, unchanged) or a private Selected offer with 3, 6 or 9 free
 * months. The offer is snapshotted at approval (`partner_offers`, one row per version), is the only price the business can
 * pay in Step 4, and is locked onto the subscription once paid, so renewals keep the original fee.
 *
 * Pricing authority lives here only: net = 9900 x (12 - free months) / 12, VAT 21 % rounded to the cent. Amounts are never
 * taken from the browser or an email link.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { onPlatformAccounts } from '../lib/mollieAccounts.js';
import { logAuditEvent } from './audit.service.js';
import { AUDIT_ACTION, ENTITY_TYPE, ACTOR_TYPE } from '../constants/auditEvents.js';

export const STANDARD_ANNUAL_FEE_CENTS = 9900;
export const SELECTED_FREE_MONTHS = [3, 6, 9];
export const OFFER_FREE_MONTHS = [0, ...SELECTED_FREE_MONTHS];
export const OFFER_VAT_RATE_BPS = 2100;

/** The amounts for one offer. Pure; the single place prices are calculated. */
export function computeOffer(freeMonths) {
  const months = Number(freeMonths);
  if (!OFFER_FREE_MONTHS.includes(months)) throw Object.assign(new Error(`Unknown offer: ${freeMonths} free months`), { status: 400, code: 'invalid_offer' });
  const annualFeeCents = Math.round((STANDARD_ANNUAL_FEE_CENTS * (12 - months)) / 12);
  const vatCents = Math.round((annualFeeCents * OFFER_VAT_RATE_BPS) / 10000);
  return {
    free_months: months,
    annual_fee_cents: annualFeeCents,
    vat_rate_bps: OFFER_VAT_RATE_BPS,
    vat_cents: vatCents,
    total_cents: annualFeeCents + vatCents,
    currency: 'EUR',
    selected_partner: months > 0,
    benefit_percent: Math.round((months / 12) * 100),
  };
}

export function isSelectedOffer(offer) {
  return !!offer && Number(offer.free_months) > 0;
}

/** True when a stored offer row still matches the pricing rule (a tampered or inconsistent snapshot blocks payment). */
export function offerIsConsistent(offer) {
  if (!offer) return false;
  try {
    const expected = computeOffer(offer.free_months);
    return expected.annual_fee_cents === offer.annual_fee_cents
      && expected.vat_cents === offer.vat_cents
      && expected.total_cents === offer.total_cents
      && offer.currency === 'EUR';
  } catch {
    return false;
  }
}

/** Public shape for the business app and Admin. */
export function presentOffer(offer) {
  if (!offer) return null;
  return {
    id: offer.id,
    version: offer.version,
    status: offer.status,
    free_months: offer.free_months,
    selected_partner: isSelectedOffer(offer),
    standard_fee_cents: STANDARD_ANNUAL_FEE_CENTS,
    annual_fee_cents: offer.annual_fee_cents,
    vat_rate_bps: offer.vat_rate_bps,
    vat_cents: offer.vat_cents,
    total_cents: offer.total_cents,
    currency: offer.currency,
    benefit_percent: Math.round((offer.free_months / 12) * 100),
    approved_at: offer.approved_at,
    locked_at: offer.locked_at,
  };
}

/** The offer the business can pay right now (status 'approved'), or null. */
export async function getCurrentOffer(partnerId) {
  const { data, error } = await supabaseAdmin
    .from('partner_offers')
    .select('*')
    .eq('partner_id', partnerId)
    .eq('status', 'approved')
    .maybeSingle();
  if (error) throw error;
  return data ?? null;
}

export async function getLatestOffer(partnerId) {
  const { data, error } = await supabaseAdmin
    .from('partner_offers')
    .select('*')
    .eq('partner_id', partnerId)
    .order('version', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data ?? null;
}

export async function listOffers(partnerId) {
  const { data, error } = await supabaseAdmin
    .from('partner_offers')
    .select('*')
    .eq('partner_id', partnerId)
    .order('version', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/**
 * Settles every unfinished first-payment attempt before a new offer version replaces the old one: open payments are
 * cancelled at Mollie, so the old price can no longer be paid. A payment Mollie is still processing (or already paid)
 * cannot be withdrawn: the reissue stops with a clear error instead of risking two charges.
 */
export async function settleOpenAttempts(partnerId) {
  const { data: attempts, error } = await supabaseAdmin
    .from('lg_subscription_attempts')
    .select('id, mollie_payment_id, status')
    .eq('partner_id', partnerId)
    .in('status', ['open', 'pending']);
  if (error) throw error;
  for (const attempt of attempts ?? []) {
    let mollieStatus = null;
    try {
      const payment = await onPlatformAccounts((client) => client.payments.get(attempt.mollie_payment_id));
      mollieStatus = payment.status;
    } catch (err) {
      console.error('[selectedPartnerOffer] could not read payment before reissue:', err.message);
    }
    if (mollieStatus === 'paid' || mollieStatus === 'authorized') return { error: 'already_paid' };
    if (mollieStatus === 'pending') return { error: 'payment_in_progress' };
    if (mollieStatus === 'open') {
      try {
        await onPlatformAccounts((client) => client.payments.cancel(attempt.mollie_payment_id));
      } catch (err) {
        console.error('[selectedPartnerOffer] Mollie cancel before reissue failed:', err.message);
        return { error: 'payment_in_progress' };
      }
    }
    await supabaseAdmin.from('lg_subscription_attempts')
      .update({ status: mollieStatus && mollieStatus !== 'open' ? mollieStatus : 'canceled', updated_at: new Date().toISOString() })
      .eq('id', attempt.id);
  }
  return { ok: true };
}

/**
 * Stores a new offer version as the one the business can pay. Any previous open version is superseded first (the partial
 * unique index allows only one open offer per business). Callers settle open payment attempts before calling this.
 */
export async function createOfferVersion(partnerId, { freeMonths, adminId, reason }) {
  const amounts = computeOffer(freeMonths);
  const latest = await getLatestOffer(partnerId);
  const now = new Date().toISOString();
  const { error: supErr } = await supabaseAdmin
    .from('partner_offers')
    .update({ status: 'superseded' })
    .eq('partner_id', partnerId)
    .eq('status', 'approved');
  if (supErr) throw supErr;
  const { data, error } = await supabaseAdmin
    .from('partner_offers')
    .insert({
      partner_id: partnerId,
      version: (latest?.version ?? 0) + 1,
      free_months: amounts.free_months,
      annual_fee_cents: amounts.annual_fee_cents,
      vat_rate_bps: amounts.vat_rate_bps,
      vat_cents: amounts.vat_cents,
      total_cents: amounts.total_cents,
      currency: amounts.currency,
      status: 'approved',
      reason: typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 500) : null,
      assigned_by: adminId ?? null,
      assigned_at: now,
      approved_at: now,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

/** Undo for an approval that failed after its offer was stored: the version is removed and the previous one restored. */
export async function discardOfferVersion(offer, previous) {
  if (!offer) return;
  await supabaseAdmin.from('partner_offers').delete().eq('id', offer.id);
  if (previous) await supabaseAdmin.from('partner_offers').update({ status: 'approved' }).eq('id', previous.id).eq('status', 'superseded');
}

export async function logOfferAssigned(partnerId, offer, { adminId, reissue = false, previousOffer = null }) {
  await logAuditEvent({
    partnerId,
    entityType: ENTITY_TYPE.ONBOARDING,
    entityId: offer.id,
    action: reissue ? AUDIT_ACTION.PARTNER_OFFER_REISSUED : AUDIT_ACTION.PARTNER_OFFER_ASSIGNED,
    actorId: adminId ?? null,
    actorType: ACTOR_TYPE.ADMIN,
    reason: offer.reason ?? null,
    metadata: {
      offer_id: offer.id,
      version: offer.version,
      free_months: offer.free_months,
      annual_fee_cents: offer.annual_fee_cents,
      total_cents: offer.total_cents,
      currency: offer.currency,
      previous_offer_id: previousOffer?.id ?? null,
      previous_free_months: previousOffer?.free_months ?? null,
    },
  });
}

/** Admin alert: an inconsistent snapshot or a payment for an offer that was no longer current. */
export async function logOfferAlert(partnerId, { offerId = null, problem, details = {} }) {
  console.error(`[selectedPartnerOffer] ALERT partner=${partnerId} offer=${offerId} problem=${problem}`, details);
  try {
    await logAuditEvent({
      partnerId,
      entityType: ENTITY_TYPE.ONBOARDING,
      entityId: offerId ?? partnerId,
      action: AUDIT_ACTION.PARTNER_OFFER_ALERT,
      actorId: null,
      actorType: ACTOR_TYPE.SYSTEM,
      metadata: { problem, ...details },
    });
  } catch (err) {
    console.error('[selectedPartnerOffer] alert audit failed:', err.message);
  }
}

/**
 * The offer a Step 4 payment must use. Returns { offer: null } for a business approved before this feature (it keeps the
 * existing Standard flow), { offer } for a valid snapshot, or { error } when the snapshot is inconsistent (payment blocked).
 */
export async function resolvePaymentOffer(partnerId) {
  const offer = await getCurrentOffer(partnerId);
  if (!offer) return { offer: null };
  if (!offerIsConsistent(offer)) {
    await logOfferAlert(partnerId, { offerId: offer.id, problem: 'inconsistent_snapshot' });
    return { error: 'offer_inconsistent' };
  }
  return { offer };
}

/** After the first payment cleared: the offer is locked to the subscription (renewals keep this fee). */
export async function lockOfferToSubscription(offerId, subscriptionId) {
  const { error } = await supabaseAdmin
    .from('partner_offers')
    .update({ status: 'paid', locked_at: new Date().toISOString(), subscription_id: subscriptionId })
    .eq('id', offerId)
    .in('status', ['approved', 'paid']);
  if (error) throw error;
}

export async function getOfferById(offerId) {
  const { data, error } = await supabaseAdmin.from('partner_offers').select('*').eq('id', offerId).maybeSingle();
  if (error) throw error;
  return data ?? null;
}
