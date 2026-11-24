/**
 * services/resendWebhook.service.js
 *
 * Pre-launch QA fix (point 22, "Email failure + safe resend") — real gap
 * closed: `markGiftInstanceDeliveryFailed` (services/lg.webhook.service.js)
 * used to only ever be called when the SYNCHRONOUS `resend.emails.send()`
 * call itself threw — a genuine bounce, which Resend reports
 * asynchronously via its own webhook well after the send call already
 * returned success, was never captured anywhere. This is the consumer for
 * that webhook (routes/webhook.js:/resend → controllers/
 * resendWebhook.controller.js → here).
 *
 * Correlates a bounce event back to the right `gift_instances` row via
 * `recipient_email_message_id` (migration 153) — the Resend message id
 * captured at send time, not anything Resend knows about our own schema.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { markGiftInstanceDeliveryFailed } from './lg.webhook.service.js';
import { GIFT_INSTANCE_STATUS } from '../constants/localgifts.js';
import { logAuditEvent } from './audit.service.js';
import { ACTOR_TYPE, AUDIT_ACTION, ENTITY_TYPE } from '../constants/auditEvents.js';

// Resend's own event-type vocabulary — only these represent a genuine,
// real delivery problem worth flipping the gift instance's status for.
// `email.sent`/`email.opened`/`email.clicked` are non-problem events,
// deliberately ignored (real no-ops, not silently dropped — see the
// controller's own logging). `email.opened` in particular says nothing about
// the Gift being opened; that is `revealed_at`.
const FAILURE_EVENT_TYPES = new Set(['email.bounced', 'email.complained', 'email.delivery_delayed']);

const EVENT_REASON = {
  'email.bounced': 'Resend reported this email bounced',
  'email.complained': 'Recipient marked this email as spam',
  'email.delivery_delayed': 'Resend reported delivery is delayed',
};

/** W02: `gift_instances` has no column for this and the provider's word is the proof, so it is recorded in the audit trail, not as a status. */
async function recordEmailOutcome(instance, action, event, messageId) {
  const partnerId = instance.location?.partner_id;
  if (!partnerId) return;
  await logAuditEvent({
    partnerId,
    entityType: ENTITY_TYPE.GIFT_INSTANCE,
    entityId: instance.id,
    action,
    actorId: null,
    actorType: ACTOR_TYPE.SYSTEM,
    metadata: { message_id: messageId, provider_event: event.type },
  });
}

/**
 * @param {{ type: string, data: { email_id?: string, to?: string[] } }} event
 * @returns {Promise<{ handled: boolean, reason?: string }>}
 */
export async function handleResendEmailEvent(event) {
  const isDelivered = event?.type === 'email.delivered';
  if (!isDelivered && !FAILURE_EVENT_TYPES.has(event?.type)) {
    return { handled: false, reason: 'not_a_failure_event' };
  }

  const messageId = event.data?.email_id;
  if (!messageId) {
    return { handled: false, reason: 'no_email_id_in_payload' };
  }

  const { data: instance, error } = await supabaseAdmin
    .from('gift_instances')
    .select('id, status, location:locations(partner_id)')
    .eq('recipient_email_message_id', messageId)
    .maybeSingle();
  if (error) throw error;
  if (!instance) {
    return { handled: false, reason: 'no_matching_gift_instance' };
  }

  if (isDelivered) {
    await recordEmailOutcome(instance, AUDIT_ACTION.GIFT_EMAIL_DELIVERED, event, messageId);
    return { handled: true, recorded: 'delivered' };
  }

  // Only ever move a `delivered` instance INTO `delivery_failed` — never
  // regress an instance that's since moved on for real reasons (already
  // flagged failed by a prior event, redeemed, refunded, expired, etc.). A
  // late-arriving bounce for a gift the recipient somehow already
  // redeemed/claimed through some other channel must not silently
  // resurrect it into a "failed" state.
  if (instance.status !== GIFT_INSTANCE_STATUS.DELIVERED) {
    return { handled: false, reason: `instance_status_is_${instance.status}_not_delivered` };
  }

  await markGiftInstanceDeliveryFailed(instance.id, `${EVENT_REASON[event.type] ?? event.type} (Resend message ${messageId})`);
  await recordEmailOutcome(instance, AUDIT_ACTION.GIFT_EMAIL_FAILED, event, messageId);
  return { handled: true };
}
