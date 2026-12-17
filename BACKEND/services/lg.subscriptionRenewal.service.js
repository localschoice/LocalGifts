/**
 * services/lg.subscriptionRenewal.service.js
 *
 * When the yearly automatic renewal starts (client decision 17 Dec 2026).
 *
 *   - A business that is still onboarding pays first, but its 12 months only start on its Go Live date (Admin's Confirm Go
 *     Live). The Mollie recurring subscription is therefore NOT created at payment; it is created at Go Live with its first
 *     renewal charge one year after Go Live, and the subscription's period is reset to run from Go Live.
 *   - An already-live business (re)subscribing starts its year at payment, as before.
 *
 * Every Mollie subscription gets an explicit `startDate` (the first renewal charge = the end of the paid year). Mollie's API
 * reference does not document what happens when startDate is left out, so it is never left out: the year that was just
 * paid can never be charged a second time on the same day.
 *
 * A failed Mollie call never undoes a payment or a Go Live: it is logged, and `ensureMissingRenewals()` (run with the
 * five-minute cron) retries at most once an hour until the renewal exists.
 */
import { addMonths } from 'date-fns';
import { formatInTimeZone } from 'date-fns-tz';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { onPlatformAccounts, webhookUrlFor } from '../lib/mollieAccounts.js';
import { LG_SUBSCRIPTION_INTERVAL, LG_SUBSCRIPTION_PLANS, LG_SUBSCRIPTION_STATUS } from '../constants/lgSubscriptions.js';

const TZ = 'Europe/Amsterdam';
const RETRY_AFTER_MS = 60 * 60 * 1000;

/** Mollie's `startDate` (YYYY-MM-DD, Amsterdam date) for a moment. */
export function mollieDate(at) {
  return formatInTimeZone(new Date(at), TZ, 'yyyy-MM-dd');
}

/** The 12-month term starting at `start`. */
export function termFrom(start) {
  const s = new Date(start);
  return { billing_start_date: s.toISOString(), current_period_end: addMonths(s, 12).toISOString() };
}

/** True when the business is live (its year has started). */
export async function partnerIsLive(partnerId) {
  const { data, error } = await supabaseAdmin.from('partners').select('onboarding_status').eq('id', partnerId).maybeSingle();
  if (error) throw error;
  return data?.onboarding_status === 'live';
}

/** The account (and client) the subscription's Mollie customer lives on. */
async function customerAccount(customerId) {
  return onPlatformAccounts(async (client, account) => {
    await client.customers.get(customerId);
    return { client, account };
  });
}

/**
 * Creates the Mollie recurring subscription for `subscription` with its first charge on `firstChargeAt`, or moves the start
 * of an existing one (a subscription paid before this rule existed, going live now). Skips a cancelled subscription.
 * Returns { ok, mollie_subscription_id } or { skipped } ; throws on a Mollie error.
 */
export async function scheduleRenewal(subscription, firstChargeAt) {
  if (!subscription?.mollie_customer_id) return { skipped: 'no_customer' };
  if (subscription.cancel_at_period_end || subscription.status === LG_SUBSCRIPTION_STATUS.CANCELLED) return { skipped: 'cancelled' };
  const startDate = mollieDate(firstChargeAt);
  const { client, account } = await customerAccount(subscription.mollie_customer_id);

  if (subscription.mollie_subscription_id) {
    await client.customerSubscriptions.update(subscription.mollie_subscription_id, { customerId: subscription.mollie_customer_id, startDate });
    return { ok: true, mollie_subscription_id: subscription.mollie_subscription_id, moved: true, startDate };
  }

  const label = subscription.offer_id ? 'Selected Partner' : (LG_SUBSCRIPTION_PLANS[subscription.plan_type]?.label ?? 'LocalGifts');
  const created = await client.customerSubscriptions.create({
    customerId: subscription.mollie_customer_id,
    amount: { currency: 'EUR', value: (subscription.price_cents / 100).toFixed(2) },
    interval: LG_SUBSCRIPTION_INTERVAL,
    startDate,
    description: `Localgifts — ${label} subscription`,
    webhookUrl: webhookUrlFor(account),
    metadata: { kind: 'lg_subscription', subscriptionId: subscription.id }, // Mollie copies this onto every renewal payment
  });
  const { error } = await supabaseAdmin
    .from('lg_subscriptions')
    .update({ mollie_subscription_id: created.id, updated_at: new Date().toISOString() })
    .eq('id', subscription.id);
  if (error) throw error;
  return { ok: true, mollie_subscription_id: created.id, startDate };
}

/**
 * Go Live: the subscription's 12 months restart from `goLiveAt`, and the yearly renewal is scheduled for one year later.
 * Never throws: a Mollie failure is logged and retried by ensureMissingRenewals().
 */
export async function startTermAtGoLive(partnerId, goLiveAt = new Date()) {
  try {
    const term = termFrom(goLiveAt);
    const { data: sub, error } = await supabaseAdmin
      .from('lg_subscriptions')
      .update({ ...term, updated_at: new Date().toISOString() })
      .eq('partner_id', partnerId)
      .select('*')
      .maybeSingle();
    if (error) throw error;
    if (!sub) return { skipped: 'no_subscription' };
    const result = await scheduleRenewal(sub, term.current_period_end);
    console.log(`[lg.subscriptionRenewal] Go Live term set | partner=${partnerId} | period_end=${term.current_period_end} | renewal=${JSON.stringify(result)}`);
    return { ...result, current_period_end: term.current_period_end };
  } catch (err) {
    console.error(`[lg.subscriptionRenewal] Go Live renewal setup FAILED (will retry) | partner=${partnerId}:`, err.message);
    return { error: err.message };
  }
}

/**
 * Safety net (five-minute cron): a live business with an active, not-cancelled subscription that has no Mollie renewal yet
 * gets one, starting at the end of its current period. A failure waits an hour before the next try.
 */
export async function ensureMissingRenewals({ now = Date.now() } = {}) {
  const { data: subs, error } = await supabaseAdmin
    .from('lg_subscriptions')
    .select('*')
    .is('mollie_subscription_id', null)
    .in('status', [LG_SUBSCRIPTION_STATUS.ACTIVE, LG_SUBSCRIPTION_STATUS.PAST_DUE])
    .eq('cancel_at_period_end', false);
  if (error) throw error;
  if (!subs?.length) return { checked: 0, created: 0, failed: 0 };
  const { data: live, error: pErr } = await supabaseAdmin
    .from('partners')
    .select('id')
    .in('id', subs.map((s) => s.partner_id))
    .eq('onboarding_status', 'live');
  if (pErr) throw pErr;
  const liveIds = new Set((live ?? []).map((p) => p.id));
  let created = 0; let failed = 0;
  for (const sub of subs) {
    if (!liveIds.has(sub.partner_id) || !sub.current_period_end) continue;
    if (sub.updated_at && now - new Date(sub.updated_at).getTime() < RETRY_AFTER_MS) continue;
    try {
      const r = await scheduleRenewal(sub, sub.current_period_end);
      if (r.ok) created += 1;
    } catch (err) {
      failed += 1;
      console.error(`[lg.subscriptionRenewal] renewal retry failed | subscription=${sub.id}:`, err.message);
      await supabaseAdmin.from('lg_subscriptions').update({ updated_at: new Date(now).toISOString() }).eq('id', sub.id);
    }
  }
  return { checked: subs.length, created, failed };
}
