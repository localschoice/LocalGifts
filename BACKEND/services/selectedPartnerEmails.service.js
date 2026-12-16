/**
 * services/selectedPartnerEmails.service.js
 *
 * Selected Partners emails (client brief 15 Dec 2026, V3, pages 6 and 8):
 *   approval    queued right after an approval (or a deliberate reissue) committed a Selected offer
 *   reminder_1  48 hours after approval if the offer is still unpaid (Admin-configurable, can be switched off)
 *   reminder_2  7 days after approval, same conditions
 *
 * `partner_offer_emails` makes each email send-once per offer version + kind (UNIQUE), logs every attempt, and lets the
 * cron retry failures. An email failure never undoes an approval or blocks Step 4. Standard businesses keep the existing
 * approval notification and get none of these.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { sendSelectedOfferEmail } from '../lib/email.js';
import { resolveRecipient } from './business.notificationPreferences.service.js';
import { isSelectedOffer, logOfferAlert } from './selectedPartnerOffer.service.js';
import { logAuditEvent } from './audit.service.js';
import { AUDIT_ACTION, ENTITY_TYPE, ACTOR_TYPE } from '../constants/auditEvents.js';

export const REMINDER_SETTINGS_KEY = 'selected_partner_reminders';
export const DEFAULT_REMINDER_SETTINGS = { enabled: true, first_after_hours: 48, second_after_hours: 168 };
const MAX_ATTEMPTS = 5;
const RETRY_AFTER_MS = 10 * 60 * 1000;
// A payment started this recently may still be completing at Mollie: reminders wait instead of nudging someone mid-payment.
const PROCESSING_WINDOW_MS = 2 * 60 * 60 * 1000;

export async function getReminderSettings() {
  const { data } = await supabaseAdmin.from('site_settings').select('value').eq('key', REMINDER_SETTINGS_KEY).maybeSingle();
  return normaliseReminderSettings(data?.value);
}

export function normaliseReminderSettings(value) {
  const v = value && typeof value === 'object' ? value : {};
  const hours = (n, fallback) => (Number.isFinite(Number(n)) && Number(n) >= 1 && Number(n) <= 24 * 60 ? Math.round(Number(n)) : fallback);
  const first = hours(v.first_after_hours, DEFAULT_REMINDER_SETTINGS.first_after_hours);
  const second = hours(v.second_after_hours, DEFAULT_REMINDER_SETTINGS.second_after_hours);
  return { enabled: v.enabled === undefined ? DEFAULT_REMINDER_SETTINGS.enabled : v.enabled === true, first_after_hours: first, second_after_hours: Math.max(second, first + 1) };
}

export async function saveReminderSettings(value, adminId) {
  const settings = normaliseReminderSettings(value);
  const { error } = await supabaseAdmin.from('site_settings').upsert({ key: REMINDER_SETTINGS_KEY, value: settings, updated_by: adminId ?? null }, { onConflict: 'key' });
  if (error) throw error;
  return settings;
}

function firstNameOf(name) {
  const first = String(name ?? '').trim().split(/\s+/)[0] ?? '';
  return first && first.toLowerCase() !== 'there' ? first : '';
}

async function businessNameOf(partnerId) {
  const { data } = await supabaseAdmin.from('locations').select('name').eq('partner_id', partnerId).order('created_at', { ascending: true }).limit(1).maybeSingle();
  return data?.name?.trim() || null;
}

async function hasPaymentInProgress(partnerId) {
  const since = new Date(Date.now() - PROCESSING_WINDOW_MS).toISOString();
  const { data } = await supabaseAdmin
    .from('lg_subscription_attempts')
    .select('id')
    .eq('partner_id', partnerId)
    .in('status', ['open', 'pending'])
    .gte('created_at', since)
    .limit(1);
  return (data ?? []).length > 0;
}

/**
 * Whether an email for this offer may still go out. Rechecked immediately before every send: a paid, activated, rejected,
 * withdrawn or reissued application stops its emails.
 */
async function stillEligible(offer, kind) {
  const { data: current } = await supabaseAdmin.from('partner_offers').select('id, status').eq('id', offer.id).maybeSingle();
  if (!current || current.status !== 'approved') return { ok: false, reason: 'offer_not_open' };
  const { data: partner } = await supabaseAdmin.from('partners').select('onboarding_status').eq('id', offer.partner_id).maybeSingle();
  if (partner?.onboarding_status !== 'approved_awaiting_payment') return { ok: false, reason: `status_${partner?.onboarding_status ?? 'missing'}` };
  if (kind !== 'approval' && (await hasPaymentInProgress(offer.partner_id))) return { ok: false, reason: 'payment_processing', retry: true };
  return { ok: true };
}

/** Creates the log row once (the UNIQUE index makes a second call a no-op) and tries to send it straight away. */
export async function queueOfferEmail(offer, kind) {
  if (!isSelectedOffer(offer)) return { skipped: 'standard' };
  const { error } = await supabaseAdmin
    .from('partner_offer_emails')
    .upsert({ offer_id: offer.id, partner_id: offer.partner_id, kind, status: 'pending' }, { onConflict: 'offer_id,kind', ignoreDuplicates: true });
  if (error) {
    console.error('[selectedPartnerEmails] could not queue email:', error.message);
    return { error: error.message };
  }
  const { data: row } = await supabaseAdmin.from('partner_offer_emails').select('*').eq('offer_id', offer.id).eq('kind', kind).maybeSingle();
  if (!row || !['pending', 'failed'].includes(row.status)) return { skipped: 'already_handled' };
  return sendQueuedEmail(row, offer);
}

/**
 * Sends one queued row. Claims it first (pending/failed -> sending, conditional on the read status) so two cron runs or a
 * cron run and an Admin resend can never both send it.
 */
export async function sendQueuedEmail(row, offerIn = null) {
  const { data: claimed } = await supabaseAdmin
    .from('partner_offer_emails')
    .update({ status: 'sending', attempts: row.attempts + 1, updated_at: new Date().toISOString() })
    .eq('id', row.id)
    .eq('status', row.status)
    .select('*');
  if (!claimed?.length) return { skipped: 'claimed_elsewhere' };

  const finish = async (fields) => {
    await supabaseAdmin.from('partner_offer_emails').update({ ...fields, updated_at: new Date().toISOString() }).eq('id', row.id);
    return fields;
  };

  try {
    const offer = offerIn ?? (await supabaseAdmin.from('partner_offers').select('*').eq('id', row.offer_id).maybeSingle()).data;
    if (!offer) return finish({ status: 'skipped', last_error: 'offer_missing' });
    const eligible = await stillEligible(offer, row.kind);
    if (!eligible.ok) return finish(eligible.retry ? { status: 'pending', last_error: eligible.reason } : { status: 'skipped', last_error: eligible.reason });

    const recipient = await resolveRecipient(offer.partner_id);
    const businessName = await businessNameOf(offer.partner_id);
    if (!recipient?.to || !businessName) {
      await logOfferAlert(offer.partner_id, { offerId: offer.id, problem: 'email_missing_data', details: { kind: row.kind, has_email: !!recipient?.to, has_business_name: !!businessName } });
      return finish({ status: 'failed', attempts: MAX_ATTEMPTS, last_error: 'missing_recipient_or_business_name' });
    }

    const { messageId } = await sendSelectedOfferEmail({
      to: recipient.to,
      kind: row.kind === 'approval' ? 'approval' : 'reminder',
      locale: recipient.locale,
      firstName: firstNameOf(recipient.ownerName),
      businessName,
      freeMonths: offer.free_months,
      annualFeeCents: offer.annual_fee_cents,
      ctaUrl: `${process.env.LG_BUSINESS_APP_URL}/business/onboarding/activate`,
    });
    return finish({ status: 'sent', sent_at: new Date().toISOString(), message_id: messageId ?? null, last_error: null });
  } catch (err) {
    console.error(`[selectedPartnerEmails] send failed (${row.kind}, offer ${row.offer_id}):`, err.message);
    return finish({ status: 'failed', last_error: String(err.message).slice(0, 500) });
  }
}

/** Admin "send again": re-sends an already-sent or failed email for the current offer version. */
export async function resendOfferEmail(emailId, adminId) {
  const { data: row, error } = await supabaseAdmin.from('partner_offer_emails').select('*').eq('id', emailId).maybeSingle();
  if (error) throw error;
  if (!row) return { error: 'not_found' };
  if (row.status === 'sending') return { error: 'in_progress' };
  const { data: reset } = await supabaseAdmin
    .from('partner_offer_emails')
    .update({ status: 'pending', attempts: 0, resent_count: row.resent_count + (row.status === 'sent' ? 1 : 0), updated_at: new Date().toISOString() })
    .eq('id', row.id)
    .eq('status', row.status)
    .select('*');
  if (!reset?.length) return { error: 'in_progress' };
  const result = await sendQueuedEmail(reset[0]);
  await logAuditEvent({
    partnerId: row.partner_id,
    entityType: ENTITY_TYPE.ONBOARDING,
    entityId: row.offer_id,
    action: AUDIT_ACTION.PARTNER_OFFER_EMAIL_RESENT,
    actorId: adminId ?? null,
    actorType: ACTOR_TYPE.ADMIN,
    metadata: { kind: row.kind, result: result?.status ?? null },
  });
  return { data: result };
}

export async function listOfferEmails(partnerId) {
  const { data, error } = await supabaseAdmin
    .from('partner_offer_emails')
    .select('id, offer_id, kind, status, attempts, last_error, sent_at, resent_count, created_at, updated_at')
    .eq('partner_id', partnerId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/** Which reminders are due for an offer approved at `approvedAt` (pure, for tests). */
export function dueReminderKinds(approvedAt, settings, now = Date.now()) {
  if (!settings.enabled) return [];
  const age = now - new Date(approvedAt).getTime();
  const kinds = [];
  if (age >= settings.first_after_hours * 3600 * 1000) kinds.push('reminder_1');
  if (age >= settings.second_after_hours * 3600 * 1000) kinds.push('reminder_2');
  return kinds;
}

/**
 * Cron entry (rides on the 5-minute scheduled-delivery trigger): queues due reminders for unpaid Selected offers and
 * retries failed/pending emails. Reminder timing restarts from a reissue automatically, because a reissue is a new offer
 * version with its own approval time, and the superseded version's emails are skipped by the eligibility recheck.
 */
export async function runSelectedPartnerEmails() {
  const settings = await getReminderSettings();
  const result = { reminders: 0, retried: 0 };

  const { data: offers } = await supabaseAdmin
    .from('partner_offers')
    .select('*')
    .eq('status', 'approved')
    .gt('free_months', 0);
  for (const offer of offers ?? []) {
    const due = dueReminderKinds(offer.approved_at, settings);
    // Only the latest due reminder is sent when both are due at once (e.g. reminders were switched on late): no double mail.
    const kind = due.includes('reminder_2') ? 'reminder_2' : due[0];
    if (!kind) continue;
    if (kind === 'reminder_2') {
      // reminder_1 is marked skipped so it never goes out after reminder_2.
      await supabaseAdmin.from('partner_offer_emails').upsert(
        { offer_id: offer.id, partner_id: offer.partner_id, kind: 'reminder_1', status: 'skipped', last_error: 'superseded_by_reminder_2' },
        { onConflict: 'offer_id,kind', ignoreDuplicates: true },
      );
    }
    const sent = await queueOfferEmail(offer, kind);
    if (sent?.status === 'sent') result.reminders += 1;
  }

  const retryBefore = new Date(Date.now() - RETRY_AFTER_MS).toISOString();
  const { data: retries } = await supabaseAdmin
    .from('partner_offer_emails')
    .select('*')
    .in('status', ['pending', 'failed'])
    .lt('attempts', MAX_ATTEMPTS)
    .lt('updated_at', retryBefore)
    .limit(50);
  for (const row of retries ?? []) {
    if (row.kind !== 'approval' && !settings.enabled) continue;
    await sendQueuedEmail(row);
    result.retried += 1;
  }
  return result;
}
