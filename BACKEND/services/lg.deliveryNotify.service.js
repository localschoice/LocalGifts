/**
 * A4 · 09 / 11 — order notifications through the EXISTING email channel only (no SMS, no new channel). Sent after a committed
 * transition, once per event (Resend idempotency key = event id + audience), and a failed email never rolls back the order.
 *   Business: new order, expired order (the restaurant sees the rest live in the app).
 *   Recipient: placed, accepted, preparing, on the way, delivered, declined, expired, delivery issue — to the Gift's recipient email
 *   (or the buyer's for a Gift for themselves). A recipient without a known email follows the status on the Gift link instead.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { sendLgDeliveryStatusEmail } from '../lib/email.js';
import { resolveRecipient } from './business.notificationPreferences.service.js';
import { setTransitionListener } from './lg.homeDelivery.service.js';

const FRONT = () => process.env.LG_FRONTEND_URL || 'http://localhost:3000';

export const COPY = {
  nl: {
    business: {
      requested: ['Nieuwe bestelling ontvangen', 'Je hebt een nieuwe bestelling. Reageer binnen 15 minuten.'],
      expired: ['Bestelling verlopen', 'Je hebt niet binnen 15 minuten gereageerd. De aanvraag is verlopen.'],
      cancelled_by_recipient: ['Bestelling geannuleerd', 'De klant heeft de bezorgaanvraag geannuleerd voordat je die had geaccepteerd. Je hoeft niets te doen.'],
    },
    recipient: {
      requested: 'Je bestelling is geplaatst. De zaak laat je weten of deze wordt aangenomen.',
      confirmed: 'Goed nieuws! Je bestelling is geaccepteerd.',
      preparing: 'Je bestelling wordt voorbereid.',
      on_the_way: 'Je bestelling is onderweg!',
      delivered: 'Je bestelling is bezorgd. Veel plezier ermee!',
      declined: 'De zaak kan je bestelling helaas niet aannemen.',
      expired: 'De zaak heeft niet op tijd gereageerd.',
      delivery_issue: 'Er is een probleem met de bezorging. Bekijk de actuele status.',
      cancelled: 'De zaak heeft je bestelling geannuleerd. Je cadeau blijft geldig: je kunt een nieuwe bezorging aanvragen.',
      cancelled_by_recipient: 'Je hebt je bezorgaanvraag geannuleerd. Je cadeau blijft geldig: je kunt later een nieuwe bezorging aanvragen.',
    },
    viewOrder: 'Bekijk bestelling', viewGift: 'Bekijk je cadeau', subject: (ref) => `Je bestelling ${ref ?? ''}`.trim(),
  },
  en: {
    business: {
      requested: ['New order received', 'You have a new order. Respond within 15 minutes.'],
      expired: ['Order expired', 'You did not respond within 15 minutes. The request has expired.'],
      cancelled_by_recipient: ['Order cancelled', 'The customer cancelled the delivery request before you accepted it. No action needed.'],
    },
    recipient: {
      requested: 'Your order has been placed. The business will confirm whether it can accept it.',
      confirmed: 'Good news! Your order has been accepted.',
      preparing: 'Your order is being prepared.',
      on_the_way: 'Your order is on the way!',
      delivered: 'Your order has been delivered. Enjoy!',
      declined: 'Unfortunately, the business cannot accept your order.',
      expired: 'The business did not respond in time.',
      delivery_issue: 'There is an issue with the delivery. Check the latest status.',
      cancelled: 'The business cancelled your order. Your gift stays valid: you can request a new delivery.',
      cancelled_by_recipient: 'You cancelled your delivery request. Your gift stays valid: you can request a new delivery later.',
    },
    viewOrder: 'View order', viewGift: 'View your gift', subject: (ref) => `Your order ${ref ?? ''}`.trim(),
  },
};

async function loadInstance(instanceId) {
  const { data } = await supabaseAdmin
    .from('gift_instances')
    .select('id, is_gift, recipient_email, buyer_email, secure_token, payment:payments!gift_instances_payment_id_fkey(locale)')
    .eq('id', instanceId)
    .maybeSingle();
  return data;
}

export async function notifyTransition({ request, newStatus, eventId, actor = null }) {
  const jobs = [];
  // Answer 14: a cancellation by the recipient tells the restaurant; one by the restaurant tells only the recipient.
  const key = newStatus === 'cancelled' && actor === 'recipient' ? 'cancelled_by_recipient' : newStatus;
  const businessCopyKey = COPY.nl.business[key] ? key : null;
  if (businessCopyKey) {
    jobs.push((async () => {
      const { data: loc } = await supabaseAdmin.from('locations').select('partner_id').eq('id', request.location_id).maybeSingle();
      if (!loc?.partner_id) return;
      const to = await resolveRecipient(loc.partner_id);
      if (!to) return;
      const c = COPY[to.locale === 'en' ? 'en' : 'nl'];
      const [heading, body] = c.business[businessCopyKey];
      await sendLgDeliveryStatusEmail({
        to: to.to, locale: to.locale, subject: `${heading}${request.reference ? ` — ${request.reference}` : ''}`, heading, body,
        ctaLabel: c.viewOrder, ctaUrl: `${FRONT()}/business/orders/${request.id}`, idempotencyKey: `delivery-${eventId}-business`,
      });
    })());
  }
  if (COPY.nl.recipient[key]) {
    jobs.push((async () => {
      const inst = await loadInstance(request.gift_instance_id);
      const to = inst?.is_gift ? inst?.recipient_email : inst?.buyer_email;
      if (!to) return; // shared-link Gift without a known email: the status is on the Gift link
      const locale = inst.payment?.locale === 'en' ? 'en' : 'nl';
      const c = COPY[locale];
      await sendLgDeliveryStatusEmail({
        to, locale, subject: c.subject(request.reference), heading: c.subject(request.reference), body: c.recipient[key],
        ctaLabel: c.viewGift, ctaUrl: `${FRONT()}/gifts/reveal/${inst.secure_token}`, idempotencyKey: `delivery-${eventId}-recipient`,
      });
    })());
  }
  const results = await Promise.allSettled(jobs);
  for (const r of results) if (r.status === 'rejected') console.error('[delivery] notification failed (order unchanged):', r.reason?.message);
}

/** Registers the listener once (imported for its side effect by the delivery controller). */
setTransitionListener((evt) => { notifyTransition(evt).catch((e) => console.error('[delivery] notify error:', e.message)); });
