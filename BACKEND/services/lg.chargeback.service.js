/**
 * services/lg.chargeback.service.js
 *
 * Chargebacks on a Gift payment. A chargeback is the buyer's bank taking the money back. Mollie does NOT change the payment's
 * status for it (it stays 'paid'); it sets `amountChargedBack` and calls the webhook. Before this, the webhook's idempotency lock
 * saw "paid, already processed" and dropped the call, so the Gift stayed fully usable after the money was gone.
 *
 * What happens now, on every Mollie webhook call for an lg_gift payment:
 *  - amountChargedBack > 0 and the Gift has no lock: the Gift is put on hold (refund_lock = 'chargeback', migration 211). Every
 *    path that respects a refund lock then holds: redemption, starting a refund, and the voucher status (BLOCKED, reason
 *    'chargeback'). An audit event and a critical alert go out so Admin can follow up with the business and the buyer.
 *  - amountChargedBack back to 0 (Mollie reversed the chargeback) and the hold is ours: the hold is lifted, audited and alerted.
 *  - a refund already pending or failed keeps its own lock; the chargeback is still alerted, since money may now go out twice.
 *
 * What it does NOT decide: who carries the loss when part of the Gift was already redeemed (the business has been or will be paid
 * for those redemptions). That is a policy question for LocalGifts; the alert carries the redeemed amount so Admin can act on it.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { REFUND_LOCK } from '../constants/voucher.js';
import { logAuditEvent } from './audit.service.js';
import { ACTOR_TYPE, AUDIT_ACTION, ENTITY_TYPE } from '../constants/auditEvents.js';
import { captureCriticalFailure, FAILURE_CATEGORY } from '../lib/monitoring.js';

/** Mollie amounts are strings like "25.00". */
export function chargedBackCents(molliePayment) {
  const value = Number(molliePayment?.amountChargedBack?.value ?? 0);
  return Number.isFinite(value) && value > 0 ? Math.round(value * 100) : 0;
}

/**
 * @returns {Promise<'locked'|'released'|'already_locked'|'other_lock'|'none'|'no_gift'>}
 */
export async function syncChargebackForMolliePayment(molliePayment) {
  const cents = chargedBackCents(molliePayment);

  const { data: payment, error } = await supabaseAdmin
    .from('payments')
    .select('id, gift_instance_id')
    .eq('mollie_payment_id', molliePayment.id)
    .maybeSingle();
  if (error) throw error;
  if (!payment?.gift_instance_id) {
    if (cents > 0) {
      captureCriticalFailure(FAILURE_CATEGORY.PAYMENT, 'Chargeback on a Gift payment with no Gift', { mollie_payment_id: molliePayment.id, charged_back_cents: cents });
    }
    return 'no_gift';
  }

  const { data: instance, error: instErr } = await supabaseAdmin
    .from('gift_instances')
    .select('id, status, type, refund_lock, balance_cents, price_paid_cents, value_cents, location:locations(partner_id)')
    .eq('id', payment.gift_instance_id)
    .maybeSingle();
  if (instErr) throw instErr;
  if (!instance) return 'no_gift';

  const context = {
    mollie_payment_id: molliePayment.id,
    gift_instance_id: instance.id,
    charged_back_cents: cents,
    gift_status: instance.status,
    balance_cents: instance.balance_cents,
    price_paid_cents: instance.price_paid_cents,
  };

  if (cents > 0) {
    if (instance.refund_lock === REFUND_LOCK.CHARGEBACK) return 'already_locked';
    if (instance.refund_lock) {
      captureCriticalFailure(FAILURE_CATEGORY.PAYMENT, 'Chargeback while a refund is open - money may go out twice', { ...context, refund_lock: instance.refund_lock });
      return 'other_lock';
    }
    const { data: locked, error: lockErr } = await supabaseAdmin
      .from('gift_instances')
      .update({ refund_lock: REFUND_LOCK.CHARGEBACK, refund_locked_at: new Date().toISOString() })
      .eq('id', instance.id)
      .is('refund_lock', null)
      .select('id')
      .maybeSingle();
    if (lockErr) {
      // e.g. migration 211 not applied yet: the CHECK constraint refuses the value. Still alert, the Gift is NOT on hold.
      captureCriticalFailure(FAILURE_CATEGORY.PAYMENT, 'Chargeback received but the Gift could not be put on hold', { ...context, error: lockErr.message });
      throw lockErr;
    }
    if (!locked) return 'other_lock'; // a refund took the lock in the same instant; the next webhook call sees it
    await audit(instance, AUDIT_ACTION.GIFT_CHARGEBACK, context);
    captureCriticalFailure(FAILURE_CATEGORY.PAYMENT, 'Chargeback: Gift put on hold', context);
    return 'locked';
  }

  if (instance.refund_lock !== REFUND_LOCK.CHARGEBACK) return 'none';
  const { data: released, error: relErr } = await supabaseAdmin
    .from('gift_instances')
    .update({ refund_lock: null, refund_locked_at: null })
    .eq('id', instance.id)
    .eq('refund_lock', REFUND_LOCK.CHARGEBACK)
    .select('id')
    .maybeSingle();
  if (relErr) throw relErr;
  if (!released) return 'none';
  await audit(instance, AUDIT_ACTION.GIFT_CHARGEBACK_REVERSED, context);
  captureCriticalFailure(FAILURE_CATEGORY.PAYMENT, 'Chargeback reversed: Gift usable again', context);
  return 'released';
}

async function audit(instance, action, metadata) {
  const partnerId = instance.location?.partner_id;
  if (!partnerId) return;
  await logAuditEvent({
    partnerId,
    entityType: ENTITY_TYPE.GIFT_INSTANCE,
    entityId: instance.id,
    action,
    actorId: null,
    actorType: ACTOR_TYPE.SYSTEM,
    metadata,
  });
}
