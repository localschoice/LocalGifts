/**
 * lib/email.onboarding.js
 *
 * Review #22 / #39 - the business onboarding emails in the new design. One
 * builder for all of them: hero photo, heading, a short message, a card with the
 * business (photo, name, city) and a status line, and one button. Each event only
 * supplies its own copy, hero image and status.
 *
 * Done so far: `submitted` ("We're reviewing your business and first Gift") and `approved` ("Your application is approved", with the membership price).
 * The other onboarding events keep the previous layout until their mocks are done.
 */
import { modernEmailHtml, contentRow, esc, euroShort, INK, FONT, EMAIL_ASSET_BASE } from './email.modern.js';

export const ONBOARDING_ICONS = { clock: `${EMAIL_ASSET_BASE}/icons/clock.png`, crown: `${EMAIL_ASSET_BASE}/icons/crown.png`, dot: `${EMAIL_ASSET_BASE}/icons/dot-green.png` };

/** Events that already use the new design. */
export const ONBOARDING_NEW_DESIGN_EVENTS = ['submitted', 'approved', 'paid', 'live'];

// W05 mail.greeting: first name only, and "Hi," with no stray space or empty name when it is absent.
const firstName = (name) => String(name ?? '').trim().split(/\s+/)[0].replace(/^there$/, ''); // 'there' is resolveRecipient's no-name placeholder
const greetEn = (name) => (firstName(name) ? `Hi ${firstName(name)},` : 'Hi,');
const greetNl = (name) => (firstName(name) ? `Hallo ${firstName(name)},` : 'Hallo,');
const fillBusinessName = (text, name) => text.replaceAll('{business_name}', name ?? '');

const EVENTS = {
  submitted: {
    hero: `${EMAIL_ASSET_BASE}/business-submission.jpg`,
    icon: 'clock',
    en: {
      subject: 'We have received your LocalGifts registration',
      heading: 'We have received your LocalGifts registration',
      body: 'We have received the registration for {business_name} and your first Gift. We will let you know when the review is complete.',
      status: 'Application received',
      cta: 'View my registration',
      hi: greetEn,
    },
    nl: {
      subject: 'Je aanmelding bij LocalGifts is ontvangen',
      heading: 'Je aanmelding bij LocalGifts is ontvangen',
      body: 'We hebben de aanmelding van {business_name} en je eerste Gift ontvangen. Je ontvangt bericht zodra de beoordeling is afgerond.',
      status: 'Aanvraag ontvangen',
      cta: 'Bekijk mijn aanmelding',
      hi: greetNl,
    },
  },
};

EVENTS.live = {
  hero: `${EMAIL_ASSET_BASE}/business-live.jpg`,
  icon: 'dot',
  iconSize: 14,
  en: {
    subject: '{business_name} is live on LocalGifts',
    heading: '{business_name} is live on LocalGifts',
    body: 'Customers can now buy your Gifts. Share your business page, sales link and QR code to get started. Manage your Gifts, sales and redemptions in your Business Center.',
    status: 'Live on LocalGifts',
    cta: 'View my business page',
    hi: greetEn,
  },
  nl: {
    subject: '{business_name} staat live op LocalGifts',
    heading: '{business_name} staat live op LocalGifts',
    body: 'Klanten kunnen je Gifts nu kopen. Deel je zaakpagina, verkooplink en QR-code om van start te gaan. Je beheert je Gifts, verkopen en verzilveringen in je Business Center.',
    status: 'Live op LocalGifts',
    cta: 'Bekijk mijn zaakpagina',
    hi: greetNl,
  },
};

EVENTS.paid = {
  hero: `${EMAIL_ASSET_BASE}/business-payment.jpg`,
  card: 'status',
  icon: 'clock',
  en: {
    subject: 'We have received your LocalGifts payment',
    heading: 'We have received your LocalGifts payment',
    body: 'Your annual subscription for {business_name} has been paid. We are completing activation and will let you know as soon as your business page is live. You do not need to do anything now.',
    statusTitle: 'Activation in progress',
    statusLine: "We'll let you know as soon as your account is live.",
    cta: 'View account status',
    hi: greetEn,
  },
  nl: {
    subject: 'Je betaling aan LocalGifts is ontvangen',
    heading: 'Je betaling aan LocalGifts is ontvangen',
    body: 'Je jaarabonnement voor {business_name} is betaald. We ronden de activatie af en laten je weten zodra je zaakpagina live staat. Je hoeft nu niets te doen.',
    statusTitle: 'Activatie bezig',
    statusLine: 'We laten je weten zodra je account live staat.',
    cta: 'Accountstatus bekijken',
    hi: greetNl,
  },
};

const euroWhole = euroShort;

EVENTS.approved = {
  hero: `${EMAIL_ASSET_BASE}/business-application-approved-v2.jpg`,
  card: 'plan',
  en: {
    subject: 'Your business and first Gift have been approved',
    heading: 'Your business and first Gift have been approved',
    body: 'Good news: {business_name} and your first Gift have been approved. Complete your payout details and annual subscription payment. We will then confirm when your page is live.',
    planTitle: 'Annual membership',
    planLine: (cents) => `${euroWhole(cents)} per year, excluding VAT`,
    cta: 'Complete my registration',
    hi: greetEn,
  },
  nl: {
    subject: 'Je zaak en eerste Gift zijn goedgekeurd',
    heading: 'Je zaak en eerste Gift zijn goedgekeurd',
    body: 'Goed nieuws: {business_name} en je eerste Gift zijn goedgekeurd. Rond je uitbetalingsgegevens en de betaling van je jaarabonnement af. Daarna bevestigen we je livegang.',
    planTitle: 'Jaarlidmaatschap',
    planLine: (cents) => `${euroWhole(cents, 'nl')} per jaar, exclusief btw`,
    cta: 'Rond mijn aanmelding af',
    hi: greetNl,
  },
};

export const onboardingSubject = (event, locale = 'nl', businessName = '') => {
  const subject = EVENTS[event]?.[locale === 'en' ? 'en' : 'nl']?.subject;
  return subject ? fillBusinessName(subject, businessName) : null;
};

/**
 * @param {object} p
 * @param {keyof typeof EVENTS} p.event
 * @param {'en'|'nl'} p.locale
 * @param {string|null} p.ownerName
 * @param {string|null} p.businessName
 * @param {string|null} p.city
 * @param {string|null} p.thumbUrl   photo of the business (optional)
 * @param {number|null} [p.planPriceCents]  yearly membership price (the `approved` event)
 * @param {string} p.ctaUrl
 * @param {string} p.helpUrl
 */
export function buildOnboardingEmailHtml(p) {
  const cfg = EVENTS[p.event];
  if (!cfg) throw new Error(`[email] No new-design template for onboarding event: ${p.event}`);
  const locale = p.locale === 'en' ? 'en' : 'nl';
  const named = cfg[locale];
  const t = { ...named, heading: fillBusinessName(named.heading, p.businessName), body: fillBusinessName(named.body, p.businessName) };
  const hi = t.hi(esc(p.ownerName));

  const isStatusCard = cfg.card === 'status';
  const statusCard = isStatusCard
    ? `<td width="76" valign="middle" align="center" style="padding:16px 0 16px 18px;"><img src="${ONBOARDING_ICONS[cfg.icon]}" width="48" height="48" alt="" style="display:block;width:48px;height:48px;border:0;" /></td>
                <td valign="middle" style="padding:16px 18px;">
                  <div style="font-size:18px;font-weight:700;color:${INK};line-height:1.3;">${esc(t.statusTitle)}</div>
                  <div style="font-size:15px;color:#3d4156;line-height:1.5;">${esc(t.statusLine)}</div>
                </td>`
    : '';
  const isPlanCard = cfg.card === 'plan';
  const planCard = isPlanCard
    ? `<td width="76" valign="middle" align="center" style="padding:16px 0 16px 18px;"><img src="${ONBOARDING_ICONS.crown}" width="60" height="48" alt="" style="display:block;width:60px;height:48px;border:0;" /></td>
                <td valign="middle" style="padding:16px 18px;">
                  <div style="font-size:18px;font-weight:700;color:${INK};line-height:1.3;">${esc(t.planTitle)}</div>
                  <div style="font-size:16px;color:#3d4156;line-height:1.5;">${esc(t.planLine(p.planPriceCents ?? 0))}</div>
                </td>`
    : '';

  const thumb = p.thumbUrl
    ? `<td width="112" valign="middle" style="padding:14px 0 14px 14px;"><img src="${esc(p.thumbUrl)}" width="112" height="84" alt="" style="display:block;width:112px;height:84px;object-fit:cover;border-radius:8px;border:0;" /></td>`
    : '';
  const lines = [
    p.businessName ? `<div style="font-size:18px;font-weight:700;color:${INK};line-height:1.3;">${esc(p.businessName)}</div>` : '',
    p.city ? `<div style="font-size:16px;color:#3d4156;line-height:1.5;">${esc(p.city)}</div>` : '',
    `<div style="margin-top:6px;font-size:16px;color:${INK};line-height:1.4;"><img src="${ONBOARDING_ICONS[cfg.icon]}" width="${cfg.iconSize ?? 20}" height="${cfg.iconSize ?? 20}" alt="" style="vertical-align:middle;border:0;margin-right:${cfg.iconSize && cfg.iconSize < 20 ? 8 : 6}px;" /><span style="vertical-align:middle;">${esc(t.status)}</span></div>`,
  ].join('');

  return modernEmailHtml({
    locale,
    title: t.heading,
    heroUrl: cfg.hero,
    bodyHtml:
      contentRow(`
              <h1 class="lg-h1" style="margin:0 0 12px;font-size:26px;line-height:1.2;font-weight:800;color:${INK};">${esc(t.heading)}</h1>
              ${hi ? `<p style="margin:0 0 8px;font-size:16px;line-height:1.5;color:#3d4156;">${hi}</p>` : ''}
              <p style="margin:0;font-size:16px;line-height:1.55;color:#3d4156;">${esc(t.body)}</p>
              <p style="margin:12px 0 0;font-size:16px;line-height:1.55;color:#3d4156;">${locale === 'nl' ? 'Het LocalGifts-team' : 'The LocalGifts team'}</p>`) +
      `<tr>
            <td class="lg-pad" style="padding:18px 28px 6px;">
              <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="background:#f2f4f9;border-radius:12px;font-family:${FONT};">
                <tr>${isStatusCard ? statusCard : isPlanCard ? planCard : `${thumb}<td valign="middle" style="padding:14px 16px;">${lines}</td>`}</tr>
              </table>
            </td>
          </tr>`,
    ctaLabel: t.cta,
    ctaUrl: p.ctaUrl,
    helpUrl: p.helpUrl,
  });
}
