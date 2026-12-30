import { Resend } from 'resend';
import { format } from 'date-fns';
import { nl as dateFnsNl } from 'date-fns/locale';
import { toZonedTime } from 'date-fns-tz';
import { generateQRBuffer, generateLocationClaimQRBuffer } from './qr.js';
import { buildPassConfirmationHtml, buildSubject } from './email.templates.js';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { buildPurchaseConfirmedHtml, purchaseConfirmedSubject } from './email.purchaseConfirmed.js';
import { buildGiftInviteEmail } from './email.giftReceived.js';
import { buildRevealShareEmail } from './email.revealShare.js';
import { buildBalanceUpdateHtml, balanceUpdateSubject } from './email.balanceUpdate.js';
import { buildOnboardingEmailHtml, onboardingSubject, ONBOARDING_NEW_DESIGN_EVENTS } from './email.onboarding.js';
import { LG_SUBSCRIPTION_PLANS, LG_SUBSCRIPTION_PLAN } from '../constants/lgSubscriptions.js';
import { buildPayoutHtml, payoutSubject } from './email.payout.js';
import { modernEmailHtml, contentRow, esc, euro, INK, EMAIL_ASSET_BASE } from './email.modern.js';

// ─── QR upload ────────────────────────────────────────────────────────────────

async function uploadQRAndGetUrl(pass_id, qrBuffer) {
  const path = `qr/${pass_id}.png`;

  const { error } = await supabaseAdmin.storage
    .from('location-images')
    .upload(path, qrBuffer, {
      contentType: 'image/png',
      upsert: true,
    });

  if (error) throw new Error(`[email] QR upload failed: ${error.message}`);

  const { data } = supabaseAdmin.storage.from('location-images').getPublicUrl(path);
  return data.publicUrl;
}

async function uploadClaimQRAndGetUrl(scan_token) {
  const qrBuffer = await generateLocationClaimQRBuffer(scan_token);
  const path = `claim-qr/${scan_token}.png`;

  const { error } = await supabaseAdmin.storage
    .from('location-images')
    .upload(path, qrBuffer, {
      contentType: 'image/png',
      upsert: true,
    });

  if (error) throw new Error(`[email] QR upload failed: ${error.message}`);

  const { data } = supabaseAdmin.storage.from('location-images').getPublicUrl(path);
  return data.publicUrl;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const SENDER_NAME       = 'Locals Choice';
const TIMEZONE          = 'Europe/Amsterdam';
const SUPPORTED_LOCALES = ['en', 'nl'];

const PASS_TYPE_LABELS = {
  '3days':   '3 Days Pass',
  '3weeks':  '3 Weeks Pass',
  '3months': '3 Months Pass',
  '1year':   '1 Year Pass',
};

// ─── Resend client ────────────────────────────────────────────────────────────

function getResend() {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error('[email] RESEND_API_KEY is not set.');
  return new Resend(apiKey);
}

function getSenderAddress() {
  return process.env.RESEND_SENDER_EMAIL || 'Support@papertopixel.co';
}

// ─── Interpolation ────────────────────────────────────────────────────────────

function interpolate(template, vars) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] ?? `{{${key}}}`);
}

// ─── CMS fetch ────────────────────────────────────────────────────────────────

async function fetchCmsEmailContent(locale) {
  try {
    const { data, error } = await supabaseAdmin
      .from('cms_content')
      .select('key, locale, value')
      .like('key', 'email.confirmation.%');

    if (error || !data || data.length === 0) return null;

    const nlMap     = {};
    const localeMap = {};

    for (const row of data) {
      if (row.locale === 'nl') nlMap[row.key] = row.value;
      if (row.locale === locale) localeMap[row.key] = row.value;
    }

    const allKeys = new Set([...Object.keys(nlMap), ...Object.keys(localeMap)]);
    const result  = {};

    for (const key of allKeys) {
      result[key] = localeMap[key] ?? nlMap[key];
    }

    if (!result['email.confirmation.subject']) return null;

    return result;
  } catch {
    return null;
  }
}

// ─── HTML builder (CMS-driven) ────────────────────────────────────────────────

function buildCmsHtml({ greeting, body, ctaLabel, footer, myPassUrl, qrDataUrl, locale }) {
  return /* html */ `<!DOCTYPE html>
<html lang="${locale}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    body        { margin: 0; padding: 0; background: #f4f4f5; font-family: 'Helvetica Neue', Arial, sans-serif; color: #18181b; }
    .wrapper    { max-width: 560px; margin: 40px auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 2px 12px rgba(0,0,0,.08); }
    .header     { background: linear-gradient(135deg, #1a1a2e 0%, #16213e 60%, #0f3460 100%); padding: 36px 40px; text-align: center; }
    .header h1  { margin: 0; color: #ffffff; font-size: 22px; letter-spacing: 0.5px; }
    .header p   { margin: 6px 0 0; color: #a1a1aa; font-size: 13px; }
    .body       { padding: 36px 40px; }
    .greeting   { font-size: 18px; font-weight: 600; margin: 0 0 16px; }
    .cms-body   { font-size: 15px; color: #52525b; line-height: 1.6; margin: 0 0 28px; }
    .btn-wrap   { text-align: center; margin: 0 0 28px; }
    .btn        { display: inline-block; padding: 13px 32px; background: #0f3460; color: #ffffff !important; text-decoration: none; border-radius: 8px; font-size: 15px; font-weight: 600; letter-spacing: 0.3px; }
    .qr-wrap    { text-align: center; margin: 0 0 24px; }
    .qr-wrap img { width: 200px; height: 200px; border-radius: 8px; border: 1px solid #e4e4e7; }
    .qr-note    { text-align: center; font-size: 13px; color: #52525b; margin: 0 0 28px; }
    .divider    { border: none; border-top: 1px solid #f4f4f5; margin: 0 0 24px; }
    .footer     { text-align: center; font-size: 12px; color: #a1a1aa; padding: 0 40px 32px; }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="header">
      <h1>Locals Choice</h1>
      <p>Pass Confirmation</p>
    </div>

    <div class="body">
      <h2 class="greeting">${greeting}</h2>
      <div class="cms-body">${body}</div>

      <div class="btn-wrap">
        <a href="${myPassUrl}" class="btn">${ctaLabel}</a>
      </div>

      <hr class="divider" />

      <div class="qr-wrap">
        <img src="${qrDataUrl}" alt="Your Locals Choice QR Code" />
      </div>
      <p class="qr-note">Show this QR code at the venue entrance.</p>
    </div>

    <div class="footer">
      <p>${footer}</p>
    </div>
  </div>
</body>
</html>`;
}

// ─── Partner dashboard email ──────────────────────────────────────────────────

export async function sendPartnerDashboardEmail({ to, name, dashboard_token, locations = [] }) {
  const frontendUrl   = process.env.FRONTEND_URL || 'http://localhost:3000';
  const dashboardPath = process.env.PARTNER_DASHBOARD_PATH || '/partner/dashboard';
  const dashboardUrl  = `${frontendUrl}${dashboardPath}/${dashboard_token}`;
  const claimsUrl     = `${frontendUrl}/vendor/claims/${dashboard_token}`;

  // Upload claim QR images for each location before building HTML
  const locationsWithQR = await Promise.all(
    locations.map(async (loc) => {
      let claim_qr_url = null;
      if (loc.scan_token) {
        try {
          claim_qr_url = await uploadClaimQRAndGetUrl(loc.scan_token);
        } catch (err) {
          console.warn(`[email] claim QR upload failed for ${loc.name}:`, err.message);
        }
      }
      return { ...loc, claim_qr_url };
    })
  );

  const venueSection = locationsWithQR.length > 0
    ? /* html */ `
      <hr class="divider" />
      <h3 style="font-size:15px; font-weight:600; margin:0 0 8px; color:#18181b;">Your venue claim QR codes</h3>
      <p class="copy" style="font-size:13px; margin-bottom:20px;">
        Print or display this QR code at your venue. Customers scan it to claim a benefit from
        their Locals Choice pass — you then confirm or reject each claim from your private
        partner dashboard.
      </p>
      ${locationsWithQR.map((loc) => /* html */ `
        <p style="font-size:13px; font-weight:700; margin:0 0 8px; color:#18181b;">${loc.name}</p>
        ${loc.claim_qr_url ? `
        <div style="text-align:center; margin:0 0 8px;">
          <img src="${loc.claim_qr_url}" alt="Claim QR – ${loc.name}" width="180" height="180"
               style="border-radius:8px; border:1px solid #e4e4e7;" />
        </div>` : ''}
        ${loc.claim_url ? `<div class="url-box" style="margin-bottom:20px; font-size:12px;">${loc.claim_url}</div>` : ''}
      `).join('')}
    `
    : '';

  const html = /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    body        { margin: 0; padding: 0; background: #f4f4f5; font-family: 'Helvetica Neue', Arial, sans-serif; color: #18181b; }
    .wrapper    { max-width: 560px; margin: 40px auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 2px 12px rgba(0,0,0,.08); }
    .header     { background: linear-gradient(135deg, #1a1a2e 0%, #16213e 60%, #0f3460 100%); padding: 36px 40px; text-align: center; }
    .header h1  { margin: 0; color: #ffffff; font-size: 22px; letter-spacing: 0.5px; }
    .header p   { margin: 6px 0 0; color: #a1a1aa; font-size: 13px; }
    .body       { padding: 36px 40px; }
    .greeting   { font-size: 18px; font-weight: 600; margin: 0 0 16px; }
    .copy       { font-size: 15px; color: #52525b; line-height: 1.6; margin: 0 0 28px; }
    .btn-wrap   { text-align: center; margin: 0 0 28px; }
    .btn        { display: inline-block; padding: 13px 32px; background: #0f3460; color: #ffffff !important; text-decoration: none; border-radius: 8px; font-size: 15px; font-weight: 600; letter-spacing: 0.3px; }
    .url-box    { background: #f4f4f5; border-radius: 8px; padding: 12px 16px; font-size: 13px; color: #52525b; word-break: break-all; margin: 0 0 24px; }
    .divider    { border: none; border-top: 1px solid #f4f4f5; margin: 0 0 24px; }
    .footer     { text-align: center; font-size: 12px; color: #a1a1aa; padding: 0 40px 32px; }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="header">
      <h1>Locals Choice</h1>
      <p>Partner Dashboard</p>
    </div>

    <div class="body">
      <h2 class="greeting">Welcome, ${name}!</h2>
      <p class="copy">
        Your private partner dashboard is ready. Use the button below to view your
        referral stats, earnings, and payout history — no login required.
      </p>

      <div class="btn-wrap">
        <a href="${dashboardUrl}" class="btn">Open My Dashboard</a>
      </div>

      <p class="copy" style="font-size:13px; margin-bottom:8px;">
        Or copy this link into your browser:
      </p>
      <div class="url-box">${dashboardUrl}</div>

      ${venueSection}

      <hr class="divider" />

      <h3 style="font-size:15px; font-weight:600; margin:0 0 8px; color:#18181b;">Manage customer claims</h3>
      <p class="copy" style="font-size:13px; margin-bottom:12px;">
        When a customer scans your QR and claims a benefit, it appears here for you to accept or reject.
        Open this link on your phone or tablet at the venue — no login required.
      </p>
      <div class="btn-wrap" style="margin-bottom:12px;">
        <a href="${claimsUrl}" class="btn" style="background:#10b981;">View &amp; Manage Claims</a>
      </div>
      <div class="url-box" style="margin-bottom:24px;">${claimsUrl}</div>

      <hr class="divider" />

      <p class="copy" style="font-size:13px; color:#a1a1aa;">
        Keep these links private — anyone with them can access your dashboard or manage claims.
        If you need new links, contact the Locals Choice team.
      </p>
    </div>

    <div class="footer">
      <p>© Locals Choice — Amsterdam</p>
    </div>
  </div>
</body>
</html>`;

  const resend = getResend();
  const from   = `"${SENDER_NAME}" <${getSenderAddress()}>`;

  const { data, error } = await resend.emails.send({
    from,
    to,
    subject: `Your Locals Choice Partner Dashboard — ${name}`,
    html,
  });

  if (error) throw new Error(`[email] Resend error: ${error.message}`);

  return { messageId: data.id, previewUrl: null };
}

// ─── Partner invite email ──────────────────────────────────────────────────────

export async function sendPartnerInviteEmail({ to, name, inviteLink }) {
  const html = /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    body        { margin: 0; padding: 0; background: #f4f4f5; font-family: 'Helvetica Neue', Arial, sans-serif; color: #18181b; }
    .wrapper    { max-width: 560px; margin: 40px auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 2px 12px rgba(0,0,0,.08); }
    .header     { background: linear-gradient(135deg, #1a1a2e 0%, #16213e 60%, #0f3460 100%); padding: 36px 40px; text-align: center; }
    .header h1  { margin: 0; color: #ffffff; font-size: 22px; letter-spacing: 0.5px; }
    .header p   { margin: 6px 0 0; color: #a1a1aa; font-size: 13px; }
    .body       { padding: 36px 40px; }
    .greeting   { font-size: 18px; font-weight: 600; margin: 0 0 16px; }
    .copy       { font-size: 15px; color: #52525b; line-height: 1.6; margin: 0 0 28px; }
    .btn-wrap   { text-align: center; margin: 0 0 28px; }
    .btn        { display: inline-block; padding: 13px 32px; background: #0f3460; color: #ffffff !important; text-decoration: none; border-radius: 8px; font-size: 15px; font-weight: 600; letter-spacing: 0.3px; }
    .url-box    { background: #f4f4f5; border-radius: 8px; padding: 12px 16px; font-size: 13px; color: #52525b; word-break: break-all; margin: 0 0 24px; }
    .divider    { border: none; border-top: 1px solid #f4f4f5; margin: 0 0 24px; }
    .footer     { text-align: center; font-size: 12px; color: #a1a1aa; padding: 0 40px 32px; }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="header">
      <h1>Locals Choice</h1>
      <p>Business OS</p>
    </div>

    <div class="body">
      <h2 class="greeting">Welcome, ${name}!</h2>
      <p class="copy">
        You've been added as a partner on Locals Choice. Set a password below to activate your
        Business OS account. This link expires in <strong>7 days</strong>.
      </p>

      <div class="btn-wrap">
        <a href="${inviteLink}" class="btn">Set My Password</a>
      </div>

      <p class="copy" style="font-size:13px; margin-bottom:8px;">
        Or copy this link into your browser:
      </p>
      <div class="url-box">${inviteLink}</div>

      <hr class="divider" />

      <p class="copy" style="font-size:13px; color:#a1a1aa;">
        If you already have a Locals Choice customer account under this email, setting a
        password here will update that same account's password — you'll be able to use it
        for both.
      </p>
    </div>

    <div class="footer">
      <p>© Locals Choice — Amsterdam</p>
    </div>
  </div>
</body>
</html>`;

  const resend = getResend();
  const from   = `"${SENDER_NAME}" <${getSenderAddress()}>`;

  const { data, error } = await resend.emails.send({
    from,
    to,
    subject: 'Set up your Locals Choice Business OS account',
    html,
  });

  if (error) throw new Error(`[email] Resend error: ${error.message}`);

  return { messageId: data.id };
}

// ─── Team member invite email ──────────────────────────────────────────────────
// Same emailed link format as sendPartnerInviteEmail (POST /api/business/accept-invite
// resolves either an Owner or a team-member token), styling cloned 1:1 — only
// the greeting/copy differ (names the inviting business + the role granted).

export async function sendTeamInviteEmail({ to, name, businessName, roleLabel, inviteLink, locale = 'en' }) {
  // Review #22/#39 - team invites use the Localgifts design (common banner, red button), like the other emails.
  const isNl = locale === 'nl';
  const safeName = escHtml(name);
  const safeBusiness = escHtml(businessName);
  const copy = isNl
    ? {
        subject: `Je bent uitgenodigd voor ${businessName} op LocalGifts`,
        title: `Je bent uitgenodigd om deel te nemen aan ${businessName}`,
        hi: `Hoi ${safeName},`.replace(' ,', ','),
        body: `Je bent uitgenodigd om deel te nemen aan <strong>${safeBusiness}</strong> op LocalGifts als <strong>${roleLabel === 'Manager' ? 'Manager' : 'Medewerker'}</strong>. Stel een wachtwoord in om je account te activeren. Deze link is <strong>7 dagen</strong> geldig.`,
        cta: 'Wachtwoord instellen',
        fallback: 'Werkt de knop niet? Kopieer dan deze link naar je browser:',
        note: 'Heb je al een LocalGifts-klantaccount met dit e-mailadres? Dan wordt het wachtwoord van dat account bijgewerkt, en kun je het voor allebei gebruiken.',
      }
    : {
        subject: `You've been invited to join ${businessName} on LocalGifts`,
        title: `You've been invited to join ${businessName}`,
        hi: `Hi ${safeName},`.replace(' ,', ','),
        body: `You've been invited to join <strong>${safeBusiness}</strong> on LocalGifts as <strong>${roleLabel}</strong>. Set a password to activate your account. This link expires in <strong>7 days</strong>.`,
        cta: 'Set my password',
        fallback: "If the button doesn't work, copy and paste this link into your browser:",
        note: "If you already have a LocalGifts customer account under this email, setting a password here updates that same account's password - you can use it for both.",
      };

  const html = lgEmailShell({
    locale: isNl ? 'nl' : 'en',
    tagline: copy.title,
    bodyHtml: `
      <h2 style="font-size:18px;font-weight:600;margin:0 0 16px;">${copy.hi}</h2>
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:0;">${copy.body}</p>
    `,
    ctaUrl: inviteLink,
    ctaLabel: copy.cta,
    // the fallback link and the account note sit quietly under the button
    footer: `${copy.fallback}<br /><span style="color:#1B1F3B;word-break:break-all;">${inviteLink}</span><br /><br />${copy.note}`,
  });

  const { data, error } = await getResend().emails.send({
    from: `"Localgifts" <${getSenderAddress()}>`,
    to,
    subject: copy.subject,
    html,
  });
  if (error) throw new Error(`[email] Resend error: ${error.message}`);
  return { messageId: data.id };
}

// ─── Email verification ───────────────────────────────────────────────────────

// Client doc "LG - Review" point 4 — this email is shared by BOTH customer
// and business sign-up (business.auth.service.js's own registerBusiness
// calls the same sendVerificationEmail wrapper), and used to be 100%
// hardcoded English regardless of either account's chosen locale — a real,
// named gap in the client's own requirement list ("all other automated
// correspondence"). Only the visible copy is branched here; the existing
// HTML/CSS scaffold and branding are untouched.
const VERIFICATION_EMAIL_LABELS = {
  en: {
    subject: 'Verify your Locals Choice email address',
    title: 'Verify your email',
    heading: 'Verify your email address',
    intro: (name) => `Hi ${name}, thanks for signing up! Click the button below to verify your email address and activate your account.`,
    cta: 'Verify email address',
    fallback: "If the button doesn't work, copy and paste this link into your browser:",
    ignore: "If you didn't create an account, you can safely ignore this email.",
    footer: (year) => `&copy; ${year} Locals Choice. All rights reserved.`,
  },
  nl: {
    subject: 'Bevestig je Locals Choice e-mailadres',
    title: 'Bevestig je e-mailadres',
    heading: 'Bevestig je e-mailadres',
    intro: (name) => `Hoi ${name}, bedankt voor je aanmelding! Klik op de knop hieronder om je e-mailadres te bevestigen en je account te activeren.`,
    cta: 'E-mailadres bevestigen',
    fallback: 'Werkt de knop niet? Kopieer en plak deze link in je browser:',
    ignore: 'Heb je geen account aangemaakt? Dan kun je deze e-mail veilig negeren.',
    footer: (year) => `&copy; ${year} Locals Choice. Alle rechten voorbehouden.`,
  },
};

const LG_VERIFICATION_LABELS = {
  en: {
    subject: 'Verify your LocalGifts email address',
    heading: 'Verify your email address',
    intro: (name) => `Hi ${name}, thanks for signing up to LocalGifts! Click the button below to verify your email address and activate your account.`,
    cta: 'Verify email address',
    fallback: "If the button doesn't work, copy and paste this link into your browser:",
    ignore: "If you didn't create an account, you can safely ignore this email.",
  },
  nl: {
    subject: 'Bevestig je LocalGifts e-mailadres',
    heading: 'Bevestig je e-mailadres',
    intro: (name) => `Hoi ${name}, bedankt voor je aanmelding bij LocalGifts! Klik op de knop hieronder om je e-mailadres te bevestigen en je account te activeren.`,
    cta: 'E-mailadres bevestigen',
    fallback: 'Werkt de knop niet? Kopieer en plak deze link in je browser:',
    ignore: 'Heb je geen account aangemaakt? Dan kun je deze e-mail veilig negeren.',
  },
};

// W05 mail.verification_*: registering a business, so never sent to a customer sign-up.
const LG_BUSINESS_VERIFICATION_LABELS = {
  en: {
    ...LG_VERIFICATION_LABELS.en,
    subject: 'Verify your email address for LocalGifts',
    intro: (name) => `${firstNameOf(name) ? `Hi ${escHtml(firstNameOf(name))},` : 'Hi,'} Verify your email address to continue registering your business with LocalGifts.`,
    cta: 'Verify my email address',
    ignore: 'Did not create an account? You can ignore this email.',
  },
  nl: {
    ...LG_VERIFICATION_LABELS.nl,
    subject: 'Bevestig je e-mailadres voor LocalGifts',
    intro: (name) => `${firstNameOf(name) ? `Hallo ${escHtml(firstNameOf(name))},` : 'Hallo,'} Bevestig je e-mailadres om verder te gaan met de aanmelding van je zaak bij LocalGifts.`,
    cta: 'Bevestig mijn e-mailadres',
    ignore: 'Heb je geen account aangemaakt? Dan kun je deze e-mail negeren.',
  },
};

const LG_PASSWORD_RESET_LABELS = {
  en: {
    subject: 'Reset your LocalGifts password',
    heading: (name) => `Hi ${name},`,
    intro: 'We received a request to reset your LocalGifts password. Click the button below to choose a new password. This link can only be used once and expires after a short time.',
    cta: 'Reset my password',
    fallback: 'Or copy this link into your browser:',
    ignore: 'If you did not request a password reset, you can safely ignore this email. Your password will not change.',
  },
  nl: {
    subject: 'Reset je LocalGifts wachtwoord',
    heading: (name) => `Hoi ${name},`,
    intro: 'We hebben een verzoek ontvangen om je LocalGifts wachtwoord te resetten. Klik op de knop hieronder om een nieuw wachtwoord te kiezen. Deze link kan maar één keer worden gebruikt en verloopt na korte tijd.',
    cta: 'Wachtwoord resetten',
    fallback: 'Of kopieer deze link naar je browser:',
    ignore: 'Heb je geen wachtwoordreset aangevraagd? Dan kun je deze e-mail veilig negeren. Je wachtwoord verandert niet.',
  },
};

// LocalGifts-branded auth email: same shell + sender as every other LG email (never "Locals Choice").
async function sendLgAuthEmail({ to, t, name, headingHtml, link, locale }) {
  // A string heading ("Verify your email address") IS the page title; a function heading is a greeting ("Hi Talha,").
  const isGreeting = typeof t.heading === 'function';
  const html = lgEmailShell({ locale,
    tagline: isGreeting ? t.subject : t.heading,
    bodyHtml: `
      ${isGreeting ? `<h2 style="font-size:18px;font-weight:600;margin:0 0 16px;">${headingHtml}</h2>` : ''}
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:0 0 16px;">${typeof t.intro === 'function' ? t.intro(escHtml(name)) : t.intro}</p>
      <p style="font-size:13px;color:#71717a;line-height:1.6;margin:0 0 6px;">${t.fallback}</p>
      <p style="font-size:12px;color:#18181b;word-break:break-all;margin:0 0 16px;">${link}</p>
      <p style="font-size:13px;color:#a1a1aa;line-height:1.6;margin:0;">${t.ignore}</p>
    `,
    ctaUrl: link,
    ctaLabel: t.cta,
  });
  const { data, error } = await getResend().emails.send({ from: `"Localgifts" <${getSenderAddress()}>`, to, subject: t.subject, html });
  if (error) throw new Error(`[email] Resend error: ${error.message}`);
  return { messageId: data.id };
}

export async function sendEmailVerificationEmail({ to, name, verificationLink, locale = 'en', brand = 'lc', audience = 'customer' }) {
  if (brand === 'lg') {
    const t = (audience === 'business' ? LG_BUSINESS_VERIFICATION_LABELS : LG_VERIFICATION_LABELS)[SUPPORTED_LOCALES.includes(locale) ? locale : 'en'];
    return sendLgAuthEmail({ to, t, name, headingHtml: t.heading, link: verificationLink, locale });
  }
  const resend = getResend();
  const from   = getSenderAddress();
  const t = VERIFICATION_EMAIL_LABELS[SUPPORTED_LOCALES.includes(locale) ? locale : 'en'];

  const { data, error } = await resend.emails.send({
    from,
    to,
    subject: t.subject,
    html: `<!DOCTYPE html>
<html lang="${locale}">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${t.title}</title></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:40px 0;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px;overflow:hidden;max-width:600px;width:100%;">
        <tr><td style="background:#18181b;padding:32px 40px;text-align:center;">
          <h1 style="color:#ffffff;margin:0;font-size:24px;font-weight:700;">Locals Choice</h1>
        </td></tr>
        <tr><td style="padding:40px;">
          <h2 style="color:#18181b;margin:0 0 16px;font-size:20px;">${t.heading}</h2>
          <p style="color:#52525b;font-size:15px;line-height:1.6;margin:0 0 24px;">${t.intro(name)}</p>
          <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:8px 0 32px;">
            <a href="${verificationLink}" style="background:#18181b;color:#ffffff;text-decoration:none;padding:14px 32px;border-radius:6px;font-size:15px;font-weight:600;display:inline-block;">${t.cta}</a>
          </td></tr></table>
          <p style="color:#71717a;font-size:13px;line-height:1.6;margin:0 0 8px;">${t.fallback}</p>
          <p style="background:#f4f4f5;border-radius:4px;padding:12px;font-size:12px;word-break:break-all;color:#18181b;margin:0 0 24px;">${verificationLink}</p>
          <p style="color:#a1a1aa;font-size:13px;margin:0;">${t.ignore}</p>
        </td></tr>
        <tr><td style="background:#f4f4f5;padding:24px 40px;text-align:center;">
          <p style="color:#a1a1aa;font-size:12px;margin:0;">${t.footer(new Date().getFullYear())}</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`,
  });

  if (error) throw error;
  return { messageId: data.id };
}

// ─── Password reset email ─────────────────────────────────────────────────────
//
// Client doc "LG - Review" point 4 — was 100% hardcoded English regardless
// of the account's chosen locale, a real named gap ("all other automated
// correspondence"). Only the visible copy is branched; scaffold untouched.
const PASSWORD_RESET_EMAIL_LABELS = {
  en: {
    subject: 'Reset your Locals Choice password',
    headerTagline: 'Password Reset',
    greeting: (name) => `Hi ${name},`,
    intro: 'We received a request to reset your Locals Choice password. Click the button below to choose a new password. This link expires in <strong>1 hour</strong>.',
    cta: 'Reset My Password',
    fallback: 'Or copy this link into your browser:',
    ignore: 'If you did not request a password reset, you can safely ignore this email. Your password will not change.',
    footer: '© Locals Choice — Amsterdam',
  },
  nl: {
    subject: 'Reset je Locals Choice wachtwoord',
    headerTagline: 'Wachtwoord resetten',
    greeting: (name) => `Hoi ${name},`,
    intro: 'We hebben een verzoek ontvangen om je Locals Choice wachtwoord te resetten. Klik op de knop hieronder om een nieuw wachtwoord te kiezen. Deze link verloopt over <strong>1 uur</strong>.',
    cta: 'Wachtwoord resetten',
    fallback: 'Of kopieer deze link naar je browser:',
    ignore: 'Heb je geen wachtwoordreset aangevraagd? Dan kun je deze e-mail veilig negeren. Je wachtwoord verandert niet.',
    footer: '© Locals Choice — Amsterdam',
  },
};

export async function sendPasswordResetEmail({ to, name, resetLink, locale = 'en', brand = 'lc' }) {
  if (brand === 'lg') {
    const t = LG_PASSWORD_RESET_LABELS[SUPPORTED_LOCALES.includes(locale) ? locale : 'en'];
    return sendLgAuthEmail({ to, t, name, headingHtml: t.heading(escHtml(name)), link: resetLink, locale });
  }
  const resetUrl = resetLink;
  const t = PASSWORD_RESET_EMAIL_LABELS[SUPPORTED_LOCALES.includes(locale) ? locale : 'en'];

  const html = /* html */ `<!DOCTYPE html>
<html lang="${locale}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    body        { margin: 0; padding: 0; background: #f4f4f5; font-family: 'Helvetica Neue', Arial, sans-serif; color: #18181b; }
    .wrapper    { max-width: 560px; margin: 40px auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 2px 12px rgba(0,0,0,.08); }
    .header     { background: linear-gradient(135deg, #1a1a2e 0%, #16213e 60%, #0f3460 100%); padding: 36px 40px; text-align: center; }
    .header h1  { margin: 0; color: #ffffff; font-size: 22px; letter-spacing: 0.5px; }
    .header p   { margin: 6px 0 0; color: #a1a1aa; font-size: 13px; }
    .body       { padding: 36px 40px; }
    .greeting   { font-size: 18px; font-weight: 600; margin: 0 0 16px; }
    .copy       { font-size: 15px; color: #52525b; line-height: 1.6; margin: 0 0 28px; }
    .btn-wrap   { text-align: center; margin: 0 0 28px; }
    .btn        { display: inline-block; padding: 13px 32px; background: #0f3460; color: #ffffff !important; text-decoration: none; border-radius: 8px; font-size: 15px; font-weight: 600; letter-spacing: 0.3px; }
    .url-box    { background: #f4f4f5; border-radius: 8px; padding: 12px 16px; font-size: 13px; color: #52525b; word-break: break-all; margin: 0 0 24px; }
    .divider    { border: none; border-top: 1px solid #f4f4f5; margin: 0 0 24px; }
    .footer     { text-align: center; font-size: 12px; color: #a1a1aa; padding: 0 40px 32px; }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="header">
      <h1>Locals Choice</h1>
      <p>${t.headerTagline}</p>
    </div>

    <div class="body">
      <h2 class="greeting">${t.greeting(name)}</h2>
      <p class="copy">${t.intro}</p>

      <div class="btn-wrap">
        <a href="${resetUrl}" class="btn">${t.cta}</a>
      </div>

      <p class="copy" style="font-size:13px; margin-bottom:8px;">
        ${t.fallback}
      </p>
      <div class="url-box">${resetUrl}</div>

      <hr class="divider" />

      <p class="copy" style="font-size:13px; color:#a1a1aa;">
        ${t.ignore}
      </p>
    </div>

    <div class="footer">
      <p>${t.footer}</p>
    </div>
  </div>
</body>
</html>`;

  const resend = getResend();
  const from   = `"${SENDER_NAME}" <${getSenderAddress()}>`;

  const { data, error } = await resend.emails.send({
    from,
    to,
    subject: t.subject,
    html,
  });

  if (error) throw new Error(`[email] Resend error: ${error.message}`);

  return { messageId: data.id };
}

// ─── Pass confirmation email ──────────────────────────────────────────────────

export async function sendPassConfirmationEmail({
  to,
  name,
  pass_id,
  secure_token,
  pass_type,
  expiration_date,
  locale = 'nl',
}) {
  const safeLocale = SUPPORTED_LOCALES.includes(locale) ? locale : 'nl';

  const appUrl       = process.env.APP_URL || 'http://localhost:3001';
  const myPassUrl    = `${process.env.FRONTEND_URL || 'http://localhost:3002'}/my-pass?token=${secure_token}`;
  const referralLink = `${appUrl}/ref/${pass_id}`;

  const expiryZoned     = toZonedTime(new Date(expiration_date), TIMEZONE);
  const formattedExpiry = format(expiryZoned, 'dd MMM yyyy');
  const passTypeLabel   = PASS_TYPE_LABELS[pass_type] || pass_type;

  const interpolationVars = {
    name,
    pass_type:       passTypeLabel,
    expiry_date:     formattedExpiry,
    expiration_date: formattedExpiry,
    my_pass_url:     myPassUrl,
    referral_link:   referralLink,
  };

  // Upload QR to Supabase Storage and use public URL (data URLs blocked by Gmail/Outlook)
  const qrBuffer  = await generateQRBuffer(pass_id);
  const qrDataUrl = await uploadQRAndGetUrl(pass_id, qrBuffer);

  let subject, htmlBody;

  const cms = await fetchCmsEmailContent(safeLocale);

  if (cms) {
    subject          = interpolate(cms['email.confirmation.subject']  ?? '', interpolationVars);
    const greeting   = interpolate(cms['email.confirmation.greeting']  ?? '', interpolationVars);
    const body       = interpolate(cms['email.confirmation.body']      ?? '', interpolationVars);
    const ctaLabel   = interpolate(cms['email.confirmation.cta_label'] ?? '', interpolationVars);
    const footer     = interpolate(cms['email.confirmation.footer']    ?? '', interpolationVars);
    htmlBody = buildCmsHtml({ greeting, body, ctaLabel, footer, myPassUrl, qrDataUrl, locale: safeLocale });
  } else {
    console.warn('[email] CMS fetch failed — falling back to hardcoded template');
    subject  = buildSubject(pass_type, safeLocale);
    htmlBody = buildPassConfirmationHtml({
      name,
      pass_type,
      formattedExpiry,
      myPassUrl,
      qrDataUrl,
      locale: safeLocale,
    });
  }

  const resend = getResend();
  const from   = `"${SENDER_NAME}" <${getSenderAddress()}>`;

  const { data, error } = await resend.emails.send({
    from,
    to,
    subject,
    html: htmlBody,
  });

  if (error) throw new Error(`[email] Resend error: ${error.message}`);

  return { messageId: data.id, previewUrl: null };
}

// ─── Matching digest email (new Benefits/Locations, expiring Benefits) ────────

const DIGEST_LABELS = {
  en: {
    eyebrow: 'Picked for you',
    heading: (name) => `Hi ${name}, we found something you'll like`,
    intro: (count) =>
      count === 1
        ? "There's a fresh pick waiting for you, matched to what you told us you love."
        : `We've lined up ${count} fresh picks for you, matched to what you told us you love.`,
    badge: { location: 'New spot', benefit: 'New benefit', expiring: 'Ending soon' },
    cta: { location: 'Explore this spot', benefit: 'Claim this benefit', expiring: 'Grab it before it ends' },
    browseAll: 'Browse all deals',
    prefsNote: 'This is based on the areas, cities, and categories you follow.',
    footer: "You're getting this because you opted in to these updates.",
    manage: 'Manage your notification preferences',
    subjectOne: (title) => `Ending soon or new — ${title}`,
    subjectMany: (count) => `${count} new picks matched to your taste`,
  },
  nl: {
    eyebrow: 'Speciaal voor jou',
    heading: (name) => `Hoi ${name}, we hebben iets voor je gevonden`,
    intro: (count) =>
      count === 1
        ? 'Er staat een nieuwe tip voor je klaar, passend bij wat je leuk vindt.'
        : `We hebben ${count} nieuwe tips voor je verzameld, passend bij wat je leuk vindt.`,
    badge: { location: 'Nieuwe plek', benefit: 'Nieuw voordeel', expiring: 'Verloopt binnenkort' },
    cta: { location: 'Bekijk deze plek', benefit: 'Claim dit voordeel', expiring: 'Pak het voor het verloopt' },
    browseAll: 'Bekijk alle deals',
    prefsNote: 'Dit is gebaseerd op de gebieden, steden en categorieën die je volgt.',
    footer: 'Je ontvangt dit omdat je je hebt aangemeld voor deze meldingen.',
    manage: 'Beheer je meldingsvoorkeuren',
    subjectOne: (title) => `Verloopt binnenkort of nieuw — ${title}`,
    subjectMany: (count) => `${count} nieuwe tips die bij je passen`,
  },
};

const BRAND_GOLD = '#AF9155';

const BADGE_COLORS = {
  location: { bg: '#eef2ff', fg: '#3730a3' },
  benefit:  { bg: '#f4efe3', fg: '#7a6329' },
  expiring: { bg: '#fef2f2', fg: '#b91c1c' },
};

// Icon panels instead of fetched photos — Supabase-hosted images render blank
// in most inboxes (Gmail's image proxy gives up on large/slow-loading remote
// images), so the card visual is built entirely from inline HTML/CSS + a
// plain-text emoji glyph, which every email client renders reliably.
const CARD_VISUAL = {
  location: { bg: `linear-gradient(135deg, #1a1a2e 0%, #16213e 60%, ${BRAND_GOLD} 140%)`, icon: '📍' },
  benefit:  { bg: `linear-gradient(135deg, #1a1a2e 0%, #16213e 60%, ${BRAND_GOLD} 140%)`, icon: '🎁' },
  expiring: { bg: 'linear-gradient(135deg, #1a1a2e 0%, #3f1d1d 60%, #b91c1c 140%)', icon: '⏳' },
};

/**
 * One combined email per customer per day, grouping every notification-type
 * match found by the matching service.
 * `items` = [{ kind: 'location'|'benefit'|'expiring', title, url }]
 */
export async function sendMatchingDigestEmail({ to, name, items = [], locale = 'nl' }) {
  const t = DIGEST_LABELS[locale] ?? DIGEST_LABELS.nl;
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
  const firstName = (name || '').split(' ')[0] || name || '';

  const cards = items.map((item) => {
    const badge = t.badge[item.kind] ?? t.badge.benefit;
    const cta = t.cta[item.kind] ?? t.cta.benefit;
    const color = BADGE_COLORS[item.kind] ?? BADGE_COLORS.benefit;
    const visual = CARD_VISUAL[item.kind] ?? CARD_VISUAL.benefit;
    const url = item.url?.startsWith('http') ? item.url : `${frontendUrl}${item.url ?? ''}`;

    const media = /* html */ `
      <div style="width:100%; height:140px; background:${visual.bg}; text-align:center; line-height:140px; font-size:48px;">
        ${visual.icon}
      </div>`;

    return /* html */ `
      <tr>
        <td style="padding:0 0 24px;">
          <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #f0f0f2; border-radius:12px; overflow:hidden;">
            <tr><td>
              <a href="${url}" style="display:block; text-decoration:none;">${media}</a>
            </td></tr>
            <tr><td style="padding:20px 22px;">
              <span style="display:inline-block; background:${color.bg}; color:${color.fg}; font-size:11px; font-weight:700; letter-spacing:0.4px; text-transform:uppercase; padding:4px 10px; border-radius:999px; margin:0 0 10px;">${badge}</span>
              <p style="margin:0 0 16px; font-size:17px; font-weight:700; color:#18181b; line-height:1.4;">${item.title}</p>
              <a href="${url}" style="display:inline-block; padding:10px 22px; background:${BRAND_GOLD}; color:#ffffff !important; text-decoration:none; border-radius:8px; font-size:13px; font-weight:600;">${cta} →</a>
            </td></tr>
          </table>
        </td>
      </tr>`;
  }).join('');

  const subject = items.length === 1 ? t.subjectOne(items[0].title) : t.subjectMany(items.length);

  const html = /* html */ `<!DOCTYPE html>
<html lang="${locale}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    body        { margin: 0; padding: 0; background: #f4f4f5; font-family: 'Helvetica Neue', Arial, sans-serif; color: #18181b; }
    .wrapper    { max-width: 600px; margin: 40px auto; background: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 20px rgba(0,0,0,.08); }
    .header     { background: linear-gradient(135deg, #1a1a2e 0%, #16213e 60%, #0f3460 100%); padding: 40px 40px 36px; text-align: center; }
    .header .eyebrow { margin: 0 0 8px; color: ${BRAND_GOLD}; font-size: 12px; font-weight: 700; letter-spacing: 1.5px; text-transform: uppercase; }
    .header h1  { margin: 0; color: #ffffff; font-size: 24px; letter-spacing: 0.2px; line-height: 1.35; }
    .body       { padding: 32px 32px 8px; }
    .intro      { font-size: 15px; color: #52525b; line-height: 1.6; margin: 0 0 28px; }
    .browse-wrap{ text-align: center; padding: 8px 32px 36px; }
    .browse-btn { display: inline-block; padding: 13px 36px; background: ${BRAND_GOLD}; color: #ffffff !important; text-decoration: none; border-radius: 8px; font-size: 14px; font-weight: 700; }
    .divider    { border: none; border-top: 1px solid #f4f4f5; margin: 0; }
    .footer     { text-align: center; font-size: 12px; color: #a1a1aa; padding: 24px 40px 32px; line-height: 1.7; }
    .footer a   { color: #71717a; }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="header">
      <p class="eyebrow">${t.eyebrow}</p>
      <h1>${t.heading(firstName)}</h1>
    </div>
    <div class="body">
      <p class="intro">${t.intro(items.length)}<br/><span style="color:#a1a1aa; font-size:13px;">${t.prefsNote}</span></p>
      <table width="100%" cellpadding="0" cellspacing="0">${cards}</table>
    </div>
    <div class="browse-wrap">
      <a href="${frontendUrl}" class="browse-btn">${t.browseAll}</a>
    </div>
    <hr class="divider" />
    <div class="footer">
      <p>${t.footer} <a href="${frontendUrl}/settings/preferences">${t.manage}</a>.</p>
      <p>© Locals Choice — Amsterdam</p>
    </div>
  </div>
</body>
</html>`;

  const resend = getResend();
  const from   = `"${SENDER_NAME}" <${getSenderAddress()}>`;

  const { data, error } = await resend.emails.send({
    from,
    to,
    subject,
    html,
  });

  if (error) throw new Error(`[email] Resend error: ${error.message}`);
  return { messageId: data.id };
}

// ─── Account deletion decision emails ─────────────────────────────────────────

export async function sendAccountDeletionApprovedEmail({ to, name }) {
  const html = /* html */ `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:'Helvetica Neue',Arial,sans-serif;color:#18181b;">
  <div style="max-width:560px;margin:40px auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,.08);">
    <div style="background:linear-gradient(135deg,#1a1a2e 0%,#16213e 60%,#0f3460 100%);padding:36px 40px;text-align:center;">
      <h1 style="margin:0;color:#ffffff;font-size:22px;letter-spacing:0.5px;">Locals Choice</h1>
      <p style="margin:6px 0 0;color:#a1a1aa;font-size:13px;">Account Deletion</p>
    </div>
    <div style="padding:36px 40px;">
      <h2 style="font-size:18px;font-weight:600;margin:0 0 16px;">Hi ${name},</h2>
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:0 0 16px;">
        Your request to delete your Locals Choice account has been reviewed and approved. Your account and any active pass have been deactivated, and your personal information has been removed from our systems, aside from records we're legally required to retain for accounting purposes.
      </p>
      <p style="font-size:13px;color:#a1a1aa;margin:0;">If you didn't request this, please contact support immediately.</p>
    </div>
    <div style="text-align:center;font-size:12px;color:#a1a1aa;padding:0 40px 32px;">
      <p>&copy; Locals Choice — Amsterdam</p>
    </div>
  </div>
</body>
</html>`;

  const resend = getResend();
  const from   = `"${SENDER_NAME}" <${getSenderAddress()}>`;

  const { data, error } = await resend.emails.send({
    from,
    to,
    subject: 'Your Locals Choice account has been deleted',
    html,
  });

  if (error) throw new Error(`[email] Resend error: ${error.message}`);
  return { messageId: data.id };
}

// ─── Order declined + refunded email ──────────────────────────────────────────

/**
 * Sent when a Location declines an order (order.service.js#transitionOrderStatus)
 * — the Mollie refund has already been created by that point, so this is a
 * confirmation, not a promise. Fire-and-forget from the caller, same as the
 * pass-purchase confirmation email — never blocks the status-update response.
 */
export async function sendOrderDeclinedEmail({ to, name, locationName, refundAmount }) {
  const amountLabel = refundAmount != null ? `€${Number(refundAmount).toFixed(2)}` : 'the full amount';

  const html = /* html */ `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:'Helvetica Neue',Arial,sans-serif;color:#18181b;">
  <div style="max-width:560px;margin:40px auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,.08);">
    <div style="background:linear-gradient(135deg,#1a1a2e 0%,#16213e 60%,#0f3460 100%);padding:36px 40px;text-align:center;">
      <h1 style="margin:0;color:#ffffff;font-size:22px;letter-spacing:0.5px;">Locals Choice</h1>
      <p style="margin:6px 0 0;color:#a1a1aa;font-size:13px;">Order Cancelled</p>
    </div>
    <div style="padding:36px 40px;">
      <h2 style="font-size:18px;font-weight:600;margin:0 0 16px;">Hi ${name},</h2>
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:0 0 16px;">
        Unfortunately <strong>${locationName}</strong> was unable to accept your order and has cancelled it.
      </p>
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:0 0 16px;">
        You have been fully refunded — <strong>${amountLabel}</strong> is on its way back to your original
        payment method. Refunds are typically visible within a few business days, depending on your bank.
      </p>
      <p style="font-size:13px;color:#a1a1aa;margin:0;">If you have questions about this order, please contact support.</p>
    </div>
    <div style="text-align:center;font-size:12px;color:#a1a1aa;padding:0 40px 32px;">
      <p>&copy; Locals Choice — Amsterdam</p>
    </div>
  </div>
</body>
</html>`;

  const resend = getResend();
  const from   = `"${SENDER_NAME}" <${getSenderAddress()}>`;

  const { data, error } = await resend.emails.send({
    from,
    to,
    subject: `Your order at ${locationName} was cancelled — refund on its way`,
    html,
  });

  if (error) throw new Error(`[email] Resend error: ${error.message}`);
  return { messageId: data.id };
}

// ─── Business OS location removal request ────────────────────────────────────

/**
 * Sent when an admin approves a partner's "Request removal" (Business OS
 * Settings → Danger zone) — the location has already been hard-deleted by
 * this point (location-deletion.service.js), so this is a confirmation.
 */
export async function sendLocationDeletionApprovedEmail({ to, name, locationName }) {
  const html = /* html */ `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:'Helvetica Neue',Arial,sans-serif;color:#18181b;">
  <div style="max-width:560px;margin:40px auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,.08);">
    <div style="background:linear-gradient(135deg,#1a1a2e 0%,#16213e 60%,#0f3460 100%);padding:36px 40px;text-align:center;">
      <h1 style="margin:0;color:#ffffff;font-size:22px;letter-spacing:0.5px;">Locals Choice</h1>
      <p style="margin:6px 0 0;color:#a1a1aa;font-size:13px;">Location Removal</p>
    </div>
    <div style="padding:36px 40px;">
      <h2 style="font-size:18px;font-weight:600;margin:0 0 16px;">Hi ${name ?? 'there'},</h2>
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:0 0 16px;">
        Your request to remove <strong>${locationName}</strong> from Locals Choice has been reviewed and approved.
        The location and all of its associated data — offers, benefits, and order history — have been permanently deleted.
      </p>
      <p style="font-size:13px;color:#a1a1aa;margin:0;">If you didn't request this, please contact support immediately.</p>
    </div>
    <div style="text-align:center;font-size:12px;color:#a1a1aa;padding:0 40px 32px;">
      <p>&copy; Locals Choice — Amsterdam</p>
    </div>
  </div>
</body>
</html>`;

  const resend = getResend();
  const from   = `"${SENDER_NAME}" <${getSenderAddress()}>`;

  const { data, error } = await resend.emails.send({
    from,
    to,
    subject: `${locationName} has been removed from Locals Choice`,
    html,
  });

  if (error) throw new Error(`[email] Resend error: ${error.message}`);
  return { messageId: data.id };
}

/**
 * Sent when an admin rejects a partner's "Request removal" — the location
 * is untouched and remains active.
 */
export async function sendLocationDeletionRejectedEmail({ to, name, locationName, note }) {
  const html = /* html */ `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:'Helvetica Neue',Arial,sans-serif;color:#18181b;">
  <div style="max-width:560px;margin:40px auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,.08);">
    <div style="background:linear-gradient(135deg,#1a1a2e 0%,#16213e 60%,#0f3460 100%);padding:36px 40px;text-align:center;">
      <h1 style="margin:0;color:#ffffff;font-size:22px;letter-spacing:0.5px;">Locals Choice</h1>
      <p style="margin:6px 0 0;color:#a1a1aa;font-size:13px;">Location Removal</p>
    </div>
    <div style="padding:36px 40px;">
      <h2 style="font-size:18px;font-weight:600;margin:0 0 16px;">Hi ${name ?? 'there'},</h2>
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:0 0 16px;">
        We've reviewed your request to remove <strong>${locationName ?? 'your location'}</strong> from Locals Choice
        and were not able to complete it at this time. The location remains active.
      </p>
      ${note ? `<p style="font-size:15px;color:#52525b;line-height:1.6;margin:0 0 16px;"><strong>Reason:</strong> ${note}</p>` : ''}
      <p style="font-size:13px;color:#a1a1aa;margin:0;">If you have questions, please contact support.</p>
    </div>
    <div style="text-align:center;font-size:12px;color:#a1a1aa;padding:0 40px 32px;">
      <p>&copy; Locals Choice — Amsterdam</p>
    </div>
  </div>
</body>
</html>`;

  const resend = getResend();
  const from   = `"${SENDER_NAME}" <${getSenderAddress()}>`;

  const { data, error } = await resend.emails.send({
    from,
    to,
    subject: `Your Locals Choice removal request for ${locationName ?? 'your location'}`,
    html,
  });

  if (error) throw new Error(`[email] Resend error: ${error.message}`);
  return { messageId: data.id };
}

export async function sendAccountDeletionRejectedEmail({ to, name, note }) {
  const html = /* html */ `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:'Helvetica Neue',Arial,sans-serif;color:#18181b;">
  <div style="max-width:560px;margin:40px auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,.08);">
    <div style="background:linear-gradient(135deg,#1a1a2e 0%,#16213e 60%,#0f3460 100%);padding:36px 40px;text-align:center;">
      <h1 style="margin:0;color:#ffffff;font-size:22px;letter-spacing:0.5px;">Locals Choice</h1>
      <p style="margin:6px 0 0;color:#a1a1aa;font-size:13px;">Account Deletion</p>
    </div>
    <div style="padding:36px 40px;">
      <h2 style="font-size:18px;font-weight:600;margin:0 0 16px;">Hi ${name},</h2>
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:0 0 16px;">
        We've reviewed your request to delete your Locals Choice account and were not able to complete it at this time. Your account remains active.
      </p>
      ${note ? `<p style="font-size:15px;color:#52525b;line-height:1.6;margin:0 0 16px;"><strong>Reason:</strong> ${note}</p>` : ''}
      <p style="font-size:13px;color:#a1a1aa;margin:0;">If you have questions, please contact support.</p>
    </div>
    <div style="text-align:center;font-size:12px;color:#a1a1aa;padding:0 40px 32px;">
      <p>&copy; Locals Choice — Amsterdam</p>
    </div>
  </div>
</body>
</html>`;

  const resend = getResend();
  const from   = `"${SENDER_NAME}" <${getSenderAddress()}>`;

  const { data, error } = await resend.emails.send({
    from,
    to,
    subject: 'Your Locals Choice account deletion request',
    html,
  });

  if (error) throw new Error(`[email] Resend error: ${error.message}`);
  return { messageId: data.id };
}

// ─── Vendor Manual Payout ──────────────────────────────────────────────────────

/**
 * Sent when Admin marks a payout batch as paid (admin.payouts.service.js
 * #markBatchPaid) — the bank transfer has already happened by this point,
 * this is a confirmation with the reference the vendor can match against
 * their own bank statement.
 */
// Client doc "LG - Review" point 4 — "payment/payout communication" is
// explicitly named in the requirement list; this was 100% hardcoded
// English with no locale param at all before this fix.
const PAYOUT_PAID_EMAIL_LABELS = {
  en: {
    tagline: 'Payout sent',
    greeting: (name) => `Hi ${name},`,
    intro: (amountLabel, periodLabel) => `Your payout of <strong>${amountLabel}</strong> has been sent to your bank account on file${periodLabel ? `, covering orders from <strong>${periodLabel}</strong>` : ''}.`,
    amountRow: 'Amount',
    referenceRow: 'Reference',
    footerNote: 'Bank transfers can take a day or two to appear, depending on your bank. You can review the full breakdown any time under Finance &amp; Payouts &gt; Payouts in your Business OS dashboard.',
    subject: (amountLabel) => `Your payout of ${amountLabel} has been sent`,
  },
  nl: {
    tagline: 'Uitbetaling verzonden',
    greeting: (name) => `Hoi ${name},`,
    intro: (amountLabel, periodLabel) => `Je uitbetaling van <strong>${amountLabel}</strong> is verzonden naar je bekende bankrekening${periodLabel ? `, voor bestellingen van <strong>${periodLabel}</strong>` : ''}.`,
    amountRow: 'Bedrag',
    referenceRow: 'Referentie',
    footerNote: 'Bankoverschrijvingen kunnen een dag of twee duren, afhankelijk van je bank. Je kunt de volledige uitsplitsing altijd bekijken onder Financiën &amp; Uitbetalingen &gt; Uitbetalingen in je Business OS-dashboard.',
    subject: (amountLabel) => `Je uitbetaling van ${amountLabel} is verzonden`,
  },
};

export async function sendPayoutPaidEmail({ to, name, amountCents, reference, periodFrom, periodTo, locale = 'en' }) {
  const amountLabel = `€${(amountCents / 100).toFixed(2)}`;
  const periodLabel  = periodFrom && periodTo
    ? `${format(toZonedTime(new Date(periodFrom), TIMEZONE), 'dd MMM yyyy')} – ${format(toZonedTime(new Date(periodTo), TIMEZONE), 'dd MMM yyyy')}`
    : null;
  const t = PAYOUT_PAID_EMAIL_LABELS[SUPPORTED_LOCALES.includes(locale) ? locale : 'en'];

  const html = /* html */ `<!DOCTYPE html>
<html lang="${locale}">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:'Helvetica Neue',Arial,sans-serif;color:#18181b;">
  <div style="max-width:560px;margin:40px auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,.08);">
    <div style="background:linear-gradient(135deg,#1a1a2e 0%,#16213e 60%,#0f3460 100%);padding:36px 40px;text-align:center;">
      <h1 style="margin:0;color:#ffffff;font-size:22px;letter-spacing:0.5px;">Locals Choice</h1>
      <p style="margin:6px 0 0;color:#a1a1aa;font-size:13px;">${t.tagline}</p>
    </div>
    <div style="padding:36px 40px;">
      <h2 style="font-size:18px;font-weight:600;margin:0 0 16px;">${t.greeting(name)}</h2>
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:0 0 16px;">
        ${t.intro(amountLabel, periodLabel)}
      </p>
      <table style="width:100%;border-collapse:collapse;margin:0 0 16px;font-size:14px;">
        <tr>
          <td style="padding:8px 0;color:#a1a1aa;">${t.amountRow}</td>
          <td style="padding:8px 0;text-align:right;font-weight:600;">${amountLabel}</td>
        </tr>
        ${reference ? `
        <tr>
          <td style="padding:8px 0;color:#a1a1aa;border-top:1px solid #f0f0f0;">${t.referenceRow}</td>
          <td style="padding:8px 0;text-align:right;font-family:monospace;border-top:1px solid #f0f0f0;">${reference}</td>
        </tr>` : ''}
      </table>
      <p style="font-size:13px;color:#a1a1aa;margin:0;">
        ${t.footerNote}
      </p>
    </div>
    <div style="text-align:center;font-size:12px;color:#a1a1aa;padding:0 40px 32px;">
      <p>&copy; Locals Choice — Amsterdam</p>
    </div>
  </div>
</body>
</html>`;

  const resend = getResend();
  const from   = `"${SENDER_NAME}" <${getSenderAddress()}>`;

  const { data, error } = await resend.emails.send({
    from,
    to,
    subject: t.subject(amountLabel),
    html,
  });

  if (error) throw new Error(`[email] Resend error: ${error.message}`);
  return { messageId: data.id };
}

// ─── Localgifts ───────────────────────────────────────────────────────────────

// 'there' is resolveRecipient's no-name placeholder; it reads fine after "Hi" only.
const hoi = (name) => (name && name !== 'there' ? `Hoi ${name},` : 'Hoi,');

const LG_LABELS = {
  en: {
    receiptSubject: (title) => `Your Localgift — ${title}`,
    receiptHeading: 'Thanks for your purchase!',
    receiptBodyMyself: (title) => `Your Localgift — <strong>${title}</strong> — is ready to use.`,
    receiptBodyGift: (title, recipient) => `Your Localgift — <strong>${title}</strong> — has been sent to <strong>${recipient}</strong>.`,
    receiptScheduled: (date) => ` It will be delivered on <strong>${date}</strong>.`,
    // Pre-launch 50-point check #17 fix — a real proof-of-purchase details
    // table (Gift/Business/Amount/Reference), same shape sendPayoutPaidEmail
    // already established for its own receipt-style email.
    receiptLocationLabel: 'Business',
    receiptCreditLabel: 'Choice',
    receiptAmountLabel: 'Amount paid',
    receiptReferenceLabel: 'Reference',
    reviewSubject: 'How was your Localgift experience?',
    reviewHeading: (name) => `Hi ${name || 'there'},`,
    reviewBody: (locationName) => `We hope you enjoyed redeeming your Localgift at <strong>${locationName}</strong>. Mind leaving a quick review?`,
    reviewCta: 'Leave a review',
    // Review-doc item 5 ("Modern Email Templates") E12 — sent once, on the
    // recipient's FIRST real reveal (services/lg.reveal.service.js, atomic
    // revealed_at check — never re-fires on a repeat visit).
    revealedSubject: 'Enjoy your Gift',
    revealedHeading: (name) => `Hi ${name || 'there'},`,
    revealedBody: (sender, locationName) => `<strong>${sender}</strong> sent you a Gift for <strong>${locationName}</strong>. Enjoy!`,
    revealedCta: 'View your Gift',
    revealedGiftLabel: 'Gift',
    revealedValueLabel: 'Gift value',
    revealedValidUntilLabel: 'Valid until',
    // Review-doc item 7 ("Gift Calendar") — sent by jobs/lgCalendarReminders.js.
    calendarReminderHeading: (name) => `Hi ${name || 'there'},`,
    calendarReminderSubjectSoon: (momentName, daysRemaining) => `${momentName} is in ${daysRemaining} day${daysRemaining === 1 ? '' : 's'}`,
    calendarReminderSubjectToday: (momentName) => `${momentName} is today`,
    calendarReminderBodySoon: (momentName, daysRemaining) => `<strong>${momentName}</strong> is coming up in ${daysRemaining} day${daysRemaining === 1 ? '' : 's'} — a good moment to find a Gift.`,
    calendarReminderBodyToday: (momentName) => `<strong>${momentName}</strong> is today — a good moment to find a Gift, if you haven't already.`,
    calendarReminderCta: 'Find a Gift',
    // Merchant notifications (Phase 3, TASK 8) — sent to the business Owner,
    // not the customer, so tone/greeting differ from the copy above.
    newSaleSubject: (title) => `New sale — ${title}`,
    newSaleHeading: (name) => `Hi ${name},`,
    newSaleBody: (title, amountLabel) => `You've got a new Localgift sale — <strong>${title}</strong> for <strong>${amountLabel}</strong>.`,
    redeemedSubject: (title) => `Gift redeemed — ${title}`,
    redeemedHeading: (name) => `Hi ${name},`,
    redeemedBody: (title, amountLabel) => (amountLabel
      ? `A customer just redeemed <strong>${amountLabel}</strong> from their Localgift — <strong>${title}</strong>.`
      : `A customer just redeemed their Localgift — <strong>${title}</strong>.`),
    deliveryFailedSubject: (title) => `Delivery issue — ${title}`,
    deliveryFailedHeading: (name) => `Hi ${name},`,
    deliveryFailedBody: (title, recipientEmail, willRetry) => `We had trouble delivering a Localgift — <strong>${title}</strong> — to <strong>${recipientEmail}</strong>.${willRetry ? " We'll retry automatically." : ''}`,
    deliveryFailedReason: (reason) => `<span style="color:#a1a1aa;">Details: ${reason}</span>`,
    // Direct user request — admin's own "Notify sender" action on a
    // delivery-failed instance. Addressed to the BUYER (the person who
    // bought/sent the Gift), not the business owner — `deliveryFailed*`
    // above is the merchant-facing notification, a different audience.
    buyerDeliveryAlertSubject: (title) => `We couldn't deliver your Localgift — ${title}`,
    buyerDeliveryAlertHeading: (name) => (name ? `Hi ${name},` : 'Hi,'),
    buyerDeliveryAlertBody: (title, recipientEmail) => `We tried to deliver your Localgift — <strong>${title}</strong> — to <strong>${recipientEmail}</strong>, but it didn't go through. This usually means the email address has a typo or doesn't exist.`,
    buyerDeliveryAlertCta: () => `If the address is wrong, reply to this email with the correct address and we'll resend it right away.`,
    weeklySummarySubject: 'Your Localgifts weekly summary',
    weeklySummaryHeading: (name) => `Hi ${name},`,
    weeklySummaryIntro: (periodLabel) => `Here's how Localgifts went for you from <strong>${periodLabel}</strong>:`,
    weeklySummaryRows: {
      sales: 'New sales',
      revenue: 'Revenue',
      redemptions: 'Redemptions',
      deliveryFailures: 'Delivery issues',
      reviews: 'Reviews received',
    },
    weeklySummaryFooter: 'You can turn this off any time from your Notification Preferences in Business OS.',
    // Client doc "LG - Review" point 4 — "payment/payout communication" is
    // explicitly named; this was hardcoded English before this fix.
    payoutPaidSubject: 'Your Localgifts payout has been sent',
    payoutPaidTagline: 'Payout sent',
    payoutPaidHeading: (name) => `Hi ${name},`,
    payoutPaidBody: (amountLabel, periodLabel) => `A payout of <strong>${amountLabel}</strong> for your redeemed Gifts${periodLabel ? ` (${periodLabel})` : ''} has been sent to your bank account.`,
    payoutPaidReference: (reference) => `Reference: ${reference}`,
    // Review-doc item 5 E16 "Business Update" — one debounced digest email
    // per admin-editing session (jobs/lgBusinessUpdateDigest.js), not one
    // per field save. Mockup's own locked copy: "No action is needed
    // unless something below needs your review."
    businessUpdateSubject: 'Your business page was updated',
    businessUpdateTagline: 'Update',
    businessUpdateHeading: (name) => `Hi ${name},`,
    businessUpdateIntro: 'We\'ve made an update to your business page or offer. No action is needed, unless something below needs your review.',
    businessUpdateEntityLocation: 'Business details',
    businessUpdateEntityGift: (label) => `Gift — ${label}`,
  },
  nl: {
    receiptSubject: (title) => `Jouw Localgift — ${title}`,
    receiptHeading: 'Bedankt voor je aankoop!',
    receiptBodyMyself: (title) => `Jouw Localgift — <strong>${title}</strong> — is klaar voor gebruik.`,
    receiptBodyGift: (title, recipient) => `Jouw Localgift — <strong>${title}</strong> — is verstuurd naar <strong>${recipient}</strong>.`,
    receiptScheduled: (date) => ` Deze wordt bezorgd op <strong>${date}</strong>.`,
    receiptLocationLabel: 'Bedrijf',
    receiptCreditLabel: 'Zelf kiezen',
    receiptAmountLabel: 'Betaald bedrag',
    receiptReferenceLabel: 'Referentie',
    reviewSubject: 'Hoe was je Localgift-ervaring?',
    reviewHeading: (name) => (name ? `Hoi ${name},` : 'Hoi,'),
    reviewBody: (locationName) => `We hopen dat je hebt genoten van je Localgift bij <strong>${locationName}</strong>. Wil je een korte review achterlaten?`,
    reviewCta: 'Laat een review achter',
    revealedSubject: 'Geniet van je cadeau',
    revealedHeading: (name) => (name ? `Hoi ${name},` : 'Hoi,'),
    revealedBody: (sender, locationName) => `<strong>${sender}</strong> heeft je een cadeau gestuurd voor <strong>${locationName}</strong>. Geniet ervan!`,
    revealedCta: 'Bekijk je cadeau',
    revealedGiftLabel: 'Cadeau',
    revealedValueLabel: 'Waarde',
    revealedValidUntilLabel: 'Geldig tot',
    calendarReminderHeading: (name) => (name ? `Hoi ${name},` : 'Hoi,'),
    calendarReminderSubjectSoon: (momentName, daysRemaining) => `${momentName} is over ${daysRemaining} dag${daysRemaining === 1 ? '' : 'en'}`,
    calendarReminderSubjectToday: (momentName) => `${momentName} is vandaag`,
    calendarReminderBodySoon: (momentName, daysRemaining) => `<strong>${momentName}</strong> is over ${daysRemaining} dag${daysRemaining === 1 ? '' : 'en'} — een goed moment om een Gift te vinden.`,
    calendarReminderBodyToday: (momentName) => `<strong>${momentName}</strong> is vandaag — een goed moment om een Gift te vinden, als je dat nog niet hebt gedaan.`,
    calendarReminderCta: 'Vind een Gift',
    newSaleSubject: (title) => `Nieuwe verkoop — ${title}`,
    newSaleHeading: hoi,
    newSaleBody: (title, amountLabel) => `Je hebt een nieuwe Localgift-verkoop — <strong>${title}</strong> voor <strong>${amountLabel}</strong>.`,
    redeemedSubject: (title) => `Cadeau ingewisseld — ${title}`,
    redeemedHeading: hoi,
    redeemedBody: (title, amountLabel) => (amountLabel
      ? `Een klant heeft zojuist <strong>${amountLabel}</strong> ingewisseld van hun Localgift — <strong>${title}</strong>.`
      : `Een klant heeft zojuist hun Localgift ingewisseld — <strong>${title}</strong>.`),
    deliveryFailedSubject: (title) => `Bezorgprobleem — ${title}`,
    deliveryFailedHeading: hoi,
    deliveryFailedBody: (title, recipientEmail, willRetry) => `We hadden moeite met het bezorgen van een Localgift — <strong>${title}</strong> — aan <strong>${recipientEmail}</strong>.${willRetry ? ' We proberen het automatisch opnieuw.' : ''}`,
    deliveryFailedReason: (reason) => `<span style="color:#a1a1aa;">Details: ${reason}</span>`,
    buyerDeliveryAlertSubject: (title) => `We konden je Localgift niet bezorgen — ${title}`,
    buyerDeliveryAlertHeading: hoi,
    buyerDeliveryAlertBody: (title, recipientEmail) => `We probeerden je Localgift — <strong>${title}</strong> — te bezorgen aan <strong>${recipientEmail}</strong>, maar dit is niet gelukt. Dit gebeurt meestal doordat het e-mailadres een typefout bevat of niet bestaat.`,
    buyerDeliveryAlertCta: () => `Klopt het adres niet? Beantwoord dan deze e-mail met het juiste adres, dan sturen we het cadeau meteen opnieuw.`,
    weeklySummarySubject: 'Jouw Localgifts weekoverzicht',
    weeklySummaryHeading: hoi,
    weeklySummaryIntro: (periodLabel) => `Dit is hoe Localgifts voor je ging van <strong>${periodLabel}</strong>:`,
    weeklySummaryRows: {
      sales: 'Nieuwe verkopen',
      revenue: 'Omzet',
      redemptions: 'Inwisselingen',
      deliveryFailures: 'Bezorgproblemen',
      reviews: 'Ontvangen reviews',
    },
    weeklySummaryFooter: 'Je kunt dit op elk moment uitzetten via je meldingsvoorkeuren in Business OS.',
    payoutPaidSubject: 'Je Localgifts-uitbetaling is verzonden',
    payoutPaidTagline: 'Uitbetaling verzonden',
    payoutPaidHeading: (name) => `Hoi ${name},`,
    payoutPaidBody: (amountLabel, periodLabel) => `Een uitbetaling van <strong>${amountLabel}</strong> voor je ingewisselde Gifts${periodLabel ? ` (${periodLabel})` : ''} is verzonden naar je bankrekening.`,
    payoutPaidReference: (reference) => `Referentie: ${reference}`,
    businessUpdateSubject: 'Je zaakpagina is bijgewerkt',
    businessUpdateTagline: 'Update',
    businessUpdateHeading: hoi,
    businessUpdateIntro: 'We hebben een update doorgevoerd op je zaakpagina of aanbod. Je hoeft niets te doen, tenzij hieronder iets aandacht nodig heeft.',
    businessUpdateEntityLocation: 'Bedrijfsgegevens',
    businessUpdateEntityGift: (label) => `Gift — ${label}`,
  },
};

// Business Onboarding (Track 03, TASK 2) — the 6 real onboarding state-
// machine transitions (services/onboardingNotifications.service.js). Kept
// as its own small dictionary rather than folded into LG_LABELS above —
// that block is customer/merchant-mixed already (recipient emails vs.
// merchant sale/redemption notices); onboarding is exclusively merchant-
// facing and has its own distinct event set, so a dedicated block reads
// clearer than interleaving a 7th unrelated concern into LG_LABELS.
//
// `paid` is the ONE event with spec-locked exact copy (CURRENT_TASK_PROMPT.md
// §9 — "Do not show a payment CTA or 'You're live' in this state"); the
// other 5 are this task's own reasonable copy, matching the app's existing
// tone (OnboardingStatusScreen.jsx), not separately spec'd.
// W05 mail.* copy. Only `changes_required` and `rejected` render through this table; the other four events use the new design in
// email.onboarding.js. Admin feedback is escaped here: it is free text and W05 requires it as text, never as markup.
const firstNameOf = (name) => String(name ?? '').trim().split(/\s+/)[0].replace(/^there$/, '');
const noteHtml = (note) => (note ? `</p><p style="font-size:15px;color:#52525b;line-height:1.6;margin:12px 0 0;white-space:pre-line;"><em>${escHtml(note)}</em>` : '');
const ONBOARDING_LABELS = {
  en: {
    changes_required: {
      subject: 'Update your LocalGifts registration',
      heading: (name) => (firstNameOf(name) ? `Hi ${escHtml(firstNameOf(name))},` : 'Hi,'),
      body: (note, business) => `The registration for ${escHtml(business)} needs a few changes. Review our feedback and resubmit your registration.${noteHtml(note)}`,
      ctaLabel: 'View feedback',
    },
    rejected: {
      subject: 'An update on your LocalGifts registration',
      heading: (name) => (firstNameOf(name) ? `Hi ${escHtml(firstNameOf(name))},` : 'Hi,'),
      body: (note, business) => `The registration for ${escHtml(business)} was not approved. Read the reason in your account. If you have a question, get in touch.${noteHtml(note)}`,
    },
    signoff: 'The LocalGifts team',
  },
  nl: {
    changes_required: {
      subject: 'Pas je LocalGifts-aanmelding aan',
      heading: (name) => (firstNameOf(name) ? `Hallo ${escHtml(firstNameOf(name))},` : 'Hallo,'),
      body: (note, business) => `Er zijn nog aanpassingen nodig aan de aanmelding van ${escHtml(business)}. Bekijk onze feedback en dien je aanmelding opnieuw in.${noteHtml(note)}`,
      ctaLabel: 'Bekijk de feedback',
    },
    rejected: {
      subject: 'Update over je LocalGifts-aanmelding',
      heading: (name) => (firstNameOf(name) ? `Hallo ${escHtml(firstNameOf(name))},` : 'Hallo,'),
      body: (note, business) => `De aanmelding van ${escHtml(business)} is niet goedgekeurd. Bekijk de reden in je account. Heb je een vraag? Neem contact met ons op.${noteHtml(note)}`,
    },
    signoff: 'Het LocalGifts-team',
  },
};

/**
 * Sends the real merchant-facing email for one of the 6 onboarding
 * transitions. Never preference-gated (unlike sendLgNewSaleEmail/etc. —
 * `lg_notification_preferences`'s 4 toggles are for ongoing operational
 * events; onboarding status changes are mandatory, not optional, the same
 * way `OnboardingStatusScreen.jsx` blocks navigation rather than treating
 * these as a dismissible notice).
 *
 * @param {object} opts
 * @param {string} opts.to
 * @param {string} opts.ownerName
 * @param {'submitted'|'changes_required'|'approved'|'paid'|'rejected'|'live'} opts.event
 * @param {string|null} [opts.note] - the admin's changes-requested/rejection note, if any
 * @param {string} [opts.locale] - defaults to 'nl', matching lg_notification_preferences' own default
 * @param {string} [opts.ctaUrl] - deep-link to the current server-authoritative
 *   business-facing route; the caller (onboardingNotifications.service.js)
 *   only passes one for events that have a real next action (changes_
 *   required/approved/live) — the label itself is resolved from
 *   ONBOARDING_LABELS per event+locale below, not caller-supplied, so it's
 *   never possible to pass a URL with no/mismatched label.
 */
export async function sendLgOnboardingStatusEmail({ to, ownerName, event, note, locale = 'nl', ctaUrl, partnerId = null }) {
  const labels = ONBOARDING_LABELS[SUPPORTED_LOCALES.includes(locale) ? locale : 'nl'];
  const t = labels[event];
  if (!t && !ONBOARDING_NEW_DESIGN_EVENTS.includes(event)) throw new Error(`[email] Unknown onboarding event: ${event}`);

  // Review #22/#39 - events that already have the new design show the business (photo, name, city).
  if (ONBOARDING_NEW_DESIGN_EVENTS.includes(event)) {
    const safeLocale = SUPPORTED_LOCALES.includes(locale) ? locale : 'nl';
    let business = null;
    if (partnerId) {
      const { data } = await supabaseAdmin
        .from('locations')
        .select('id, name, images, city:cities(name)')
        .eq('partner_id', partnerId)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();
      business = data ?? null;
    }
    // The membership price in the "approved" email: the Standard rate (EUR 99 excl. VAT), also for a business that is
    // joining again after a subscription ended (client decision 17 Dec 2026: rejoining defaults to Standard).
    const planPriceCents = event === 'approved' ? LG_SUBSCRIPTION_PLANS[LG_SUBSCRIPTION_PLAN.DAY_ONE].price_cents : null;
    const appUrl = process.env.LG_BUSINESS_APP_URL || process.env.LG_FRONTEND_URL || 'http://localhost:3000';
    const html = buildOnboardingEmailHtml({
      event,
      locale: safeLocale,
      ownerName,
      businessName: business?.name ?? null,
      city: business?.city?.name ?? null,
      thumbUrl: (business?.images ?? []).find((u) => typeof u === 'string' && /^https:\/\//.test(u)) ?? null,
      planPriceCents,
      // W05 mail.live_action reads "View my business page", so it opens that page rather than the dashboard.
      ctaUrl: event === 'live' && business?.id ? `${appUrl}/place/${business.id}` : ctaUrl || `${appUrl}/business`,
      helpUrl: `${appUrl}/business/more/help`,
    });
    const { data: sent, error: sendError } = await getResend().emails.send({
      from: `"Localgifts" <${getSenderAddress()}>`, to, subject: onboardingSubject(event, safeLocale, business?.name), html,
    });
    if (sendError) throw new Error(`[email] Resend error: ${sendError.message}`);
    return { messageId: sent.id };
  }

  let businessName = '';
  if (partnerId) {
    const { data } = await supabaseAdmin.from('locations').select('name').eq('partner_id', partnerId).order('created_at', { ascending: true }).limit(1).maybeSingle();
    businessName = data?.name ?? '';
  }
  const html = lgEmailShell({ locale,
    tagline: t.subject,
    bodyHtml: `
      <h2 style="font-size:18px;font-weight:600;margin:0 0 16px;">${t.heading(ownerName)}</h2>
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:0;">${t.body(note, businessName)}</p>
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:12px 0 0;">${labels.signoff}</p>
    `,
    ctaUrl: ctaUrl && t.ctaLabel ? ctaUrl : undefined,
    ctaLabel: t.ctaLabel ?? undefined,
  });

  const resend = getResend();
  const from   = `"Localgifts" <${getSenderAddress()}>`;

  const { data, error } = await resend.emails.send({ from, to, subject: t.subject, html });
  if (error) throw new Error(`[email] Resend error: ${error.message}`);
  return { messageId: data.id };
}

// Selected Partners (client brief 15 Dec 2026, V3, pages 6 and 8): the personal offer email after approval and the two
// payment reminders. Copy is the brief's own NL/EN text. The link only opens Step 4 (sign-in required); it carries no price.
const SELECTED_OFFER_COPY = {
  nl: {
    approval: {
      subject: 'Je zaak is goedgekeurd – jouw persoonlijke LocalGifts-aanbod',
      heading: 'Welkom bij onze selectie.',
      body: (v) => [
        `Goed nieuws! ${v.business} is goedgekeurd en persoonlijk geselecteerd als LocalGifts Selected Partner.`,
        `Je krijgt ${v.months} maanden gratis en betaalt slechts ${v.fee} per jaar excl. btw voor 12 maanden volledige toegang.`,
        'Zolang je aangesloten blijft, krijg je dit voordeel ieder jaar opnieuw cadeau. Rond je aanmelding af om jouw zaak te activeren.',
      ],
      cta: 'Bekijk mijn persoonlijke aanbod',
      note: 'Je ziet het definitieve betaalbedrag en de abonnementsvoorwaarden in stap 4.',
    },
    reminder: {
      subject: 'Jouw persoonlijke LocalGifts-aanbod staat klaar',
      heading: 'Jouw persoonlijke aanbod staat klaar',
      body: (v) => [
        `Jouw zaak is goedgekeurd. Je persoonlijke aanbod van ${v.months} maanden gratis staat klaar: ${v.fee} per jaar excl. btw, voor 12 maanden toegang.`,
        'Rond je aanmelding af wanneer het jou uitkomt.',
      ],
      cta: 'Bekijk mijn aanbod →',
      note: null,
    },
    hi: (n) => (n ? `Hallo ${n},` : 'Hallo,'),
  },
  en: {
    approval: {
      subject: 'Your business is approved – your personal LocalGifts offer',
      heading: 'Welcome to our selection.',
      body: (v) => [
        `Great news! ${v.business} has been approved and personally selected as a LocalGifts Selected Partner.`,
        `Enjoy ${v.months} months free and pay just ${v.fee} per year excl. VAT for 12 months of full access.`,
        'Keep your benefit every year while your subscription remains continuously active. Complete your registration to activate your business.',
      ],
      cta: 'View my personal offer',
      note: 'Your final payment amount and subscription terms are shown in Step 4.',
    },
    reminder: {
      subject: 'Your personal LocalGifts offer is ready',
      heading: 'Your personal offer is ready',
      body: (v) => [
        `Your business is approved. Your personal offer of ${v.months} months free is ready: ${v.fee} per year excl. VAT, for 12 months of access.`,
        'Complete your registration when convenient.',
      ],
      cta: 'View my offer →',
      note: null,
    },
    hi: (n) => (n ? `Hi ${n},` : 'Hi,'),
  },
};

export function formatOfferEuro(cents, locale) {
  const value = (cents / 100).toFixed(2);
  return `€${locale === 'nl' ? value.replace('.', ',') : value}`;
}

/** Subject + HTML of a Selected Partner email (exported for tests and the Admin preview). */
export function buildSelectedOfferEmail({ kind, locale, firstName, businessName, freeMonths, annualFeeCents, ctaUrl }) {
  const lang = locale === 'en' ? 'en' : 'nl';
  const copy = SELECTED_OFFER_COPY[lang];
  const t = kind === 'approval' ? copy.approval : copy.reminder;
  const vars = { business: esc(businessName), months: Number(freeMonths), fee: formatOfferEuro(annualFeeCents, lang) };
  const paragraphs = t.body(vars).map((line) => `<p style="font-size:15px;color:#52525b;line-height:1.6;margin:0 0 12px;">${line}</p>`).join('');
  const html = lgEmailShell({
    locale: lang,
    tagline: t.heading,
    bodyHtml: `
      <h2 style="font-size:18px;font-weight:600;margin:0 0 16px;">${esc(copy.hi(firstName))}</h2>
      ${paragraphs}
    `,
    ctaLabel: t.cta,
    ctaUrl,
    footer: t.note ? `<p style="font-size:13px;color:#6b7280;line-height:1.5;margin:12px 0 0;text-align:center;">${t.note}</p>` : '',
  });
  return { subject: t.subject, html };
}

export async function sendSelectedOfferEmail({ to, ...opts }) {
  const { subject, html } = buildSelectedOfferEmail(opts);
  const { data, error } = await getResend().emails.send({ from: `"Localgifts" <${getSenderAddress()}>`, to, subject, html });
  if (error) throw new Error(`[email] Resend error: ${error.message}`);
  return { messageId: data.id };
}

const EARLY_ACCESS_COPY = {
  en: {
    subject: "You’re on the list! 🎁 | LocalGifts",
    heading: "You’re in. Something special is coming.",
    hi: (n) => (n ? `Hi ${n},` : 'Hi,'),
    p1: 'The best gifts are closer than you think. And you’ll be among the first to discover them.',
    p2: 'We’re bringing together special local businesses, thoughtful gifts and new ways to surprise someone.',
    p3: 'Our first collection is coming to Haarlem and the surrounding area.',
    p4: 'We’ll let you know as soon as it’s ready.',
    tag: 'Great gifts. Local discoveries. Real surprises.',
    bye: 'See you soon,<br>The LocalGifts Team',
    nospam: 'No spam. Just the best of local.',
    unsub: 'Unsubscribe',
  },
  nl: {
    subject: 'Je staat op de lijst! 🎁 | LocalGifts',
    heading: 'Je bent erbij. Er komt iets bijzonders aan.',
    hi: (n) => (n ? `Hi ${n},` : 'Hi,'),
    p1: 'De mooiste cadeaus liggen dichterbij dan je denkt. En jij ontdekt ze als een van de eersten.',
    p2: 'We brengen bijzondere lokale ondernemers, originele cadeaus en nieuwe manieren om iemand te verrassen samen.',
    p3: 'Onze eerste collectie komt binnenkort naar Haarlem en omstreken.',
    p4: 'Zodra het zover is, hoor jij van ons.',
    tag: 'Bijzondere cadeaus. Lokale ontdekkingen. Echte verrassingen.',
    bye: 'Tot snel!<br>Team LocalGifts',
    nospam: 'Geen spam. Alleen het beste van lokaal.',
    unsub: 'Uitschrijven',
  },
};
const escHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * Coming Soon sign-up (26/27 Oct review): the confirmation email for someone who joined the early-access list, in the language they
 * signed up in. LocalGifts branding, with a working unsubscribe link (also sent as the List-Unsubscribe header). Resolves only when
 * the email service accepted the message, so the page can say "we've sent you a confirmation" truthfully; throws otherwise.
 */
export async function sendEarlyAccessConfirmationEmail({ to, firstName, locale = 'nl', unsubscribeToken }) {
  const c = EARLY_ACCESS_COPY[locale === 'en' ? 'en' : 'nl'];
  const frontend = process.env.LG_FRONTEND_URL || 'http://localhost:3000';
  const unsubUrl = `${frontend}/early-access/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`;
  const para = (txt) => `<p style="font-size:16px;color:#3d4156;line-height:1.55;margin:0 0 14px;">${txt}</p>`;
  const html = lgEmailShell({
    locale: locale === 'en' ? 'en' : 'nl',
    tagline: c.heading,
    bodyHtml: `${para(c.hi(escHtml(firstName)))}${para(c.p1)}${para(c.p2)}${para(c.p3)}${para(c.p4)}${para(`<strong>${c.tag}</strong>`)}${para(c.bye)}`,
    footer: `${c.nospam} · <a href="${unsubUrl}" style="color:#9096aa;text-decoration:underline;">${c.unsub}</a>`,
  });
  const { data, error } = await getResend().emails.send({
    from: `"LocalGifts" <${getSenderAddress()}>`,
    to,
    subject: c.subject,
    html,
    headers: { 'List-Unsubscribe': `<${unsubUrl}>` },
  });
  if (error) throw new Error(`[email] Resend error: ${error.message}`);
  return { messageId: data.id };
}

const HANDOVER_LABELS = {
  nl: {
    subject: 'Je LocalGifts-account staat klaar',
    heading: (name) => `Welkom bij LocalGifts, ${name}!`,
    body: (business) => `We hebben ${business} samen met je aangemeld bij LocalGifts. Stel hieronder een wachtwoord in om het account over te nemen en je bedrijf zelf te beheren. Deze link is 7 dagen geldig.`,
    cta: 'Wachtwoord instellen',
  },
  en: {
    subject: 'Your LocalGifts account is ready',
    heading: (name) => `Welcome to LocalGifts, ${name}!`,
    body: (business) => `We set up ${business} on LocalGifts together with you. Set a password below to take over the account and manage your business yourself. This link expires in 7 days.`,
    cta: 'Set my password',
  },
};

/**
 * Review #11 (Admin-assisted onboarding) - the hand-over email for a business an
 * admin onboarded in person. LocalGifts-branded (same shell/sender as every other
 * LG email) and linking to the LocalGifts set-password page - never the Locals
 * Choice "Business OS" invite.
 */
export async function sendLgBusinessHandoverEmail({ to, ownerName, businessName, setPasswordUrl, locale = 'nl' }) {
  const t = HANDOVER_LABELS[SUPPORTED_LOCALES.includes(locale) ? locale : 'nl'];
  const html = lgEmailShell({ locale,
    tagline: t.subject,
    bodyHtml: `
      <h2 style="font-size:18px;font-weight:600;margin:0 0 16px;">${t.heading(escHtml(ownerName))}</h2>
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:0;">${t.body(escHtml(businessName))}</p>
    `,
    ctaUrl: setPasswordUrl,
    ctaLabel: t.cta,
  });

  const resend = getResend();
  const from   = `"Localgifts" <${getSenderAddress()}>`;
  const { data, error } = await resend.emails.send({ from, to, subject: t.subject, html });
  if (error) throw new Error(`[email] Resend error: ${error.message}`);
  return { messageId: data.id };
}

/** A date in the reader's language: 05 nov 2026 / 05 Nov 2026. */
function emailDate(date, locale, pattern = 'dd MMM yyyy') {
  return format(toZonedTime(new Date(date), TIMEZONE), pattern, locale === 'en' ? undefined : { locale: dateFnsNl });
}

/**
 * Sends one Localgifts email. `idempotencyKey` (ids only, never a token) makes Resend drop a repeat of the same logical email within 24 hours:
 * the second line of defence behind each trigger's own guard. Left out where a resend is meant, or where a failed send is retried, because
 * Resend's docs do not say a failed attempt frees its key.
 */
async function sendLgEmail({ to, subject, html, text, idempotencyKey }) {
  const { data, error } = await getResend().emails.send(
    { from: `"Localgifts" <${getSenderAddress()}>`, to, subject, html, ...(text ? { text } : {}) },
    idempotencyKey ? { idempotencyKey } : undefined,
  );
  if (error) throw new Error(`[email] Resend error: ${error.message}`);
  return { messageId: data.id };
}

/**
 * Review #22/#39 - the shared shell for every Localgifts email that does not have its own artwork yet:
 * the common banner (it already carries the logo), a heading, the content, one red button and the quiet
 * footer - the same look as the purchase / gift / onboarding / payout emails. Callers keep passing the
 * same `{ tagline, occasionBannerText, bodyHtml, ctaLabel, ctaUrl, footer }`. `tagline` is plain text (often a subject holding a Gift
 * title) and is escaped here; `bodyHtml` must arrive already escaped.
 */
function lgEmailShell({ tagline, occasionBannerText, bodyHtml, ctaLabel, ctaUrl, footer, locale }) {
  const heading = occasionBannerText || tagline;
  // Old bodies were written for the previous layout (18px greeting, 15px grey text) - bring them in line
  // with the new typography so every email reads the same.
  const content = String(bodyHtml ?? '')
    .replace(/font-size:18px;font-weight:600;margin:0 0 16px;/g, 'font-size:16px;font-weight:400;color:#3d4156;line-height:1.5;margin:0 0 8px;')
    .replace(/font-size:15px;color:#52525b;line-height:1\.6;/g, 'font-size:16px;color:#3d4156;line-height:1.55;');
  const frontend = process.env.LG_FRONTEND_URL || 'http://localhost:3000';
  return modernEmailHtml({
    locale: locale === 'en' ? 'en' : 'nl',
    title: heading,
    heroUrl: `${EMAIL_ASSET_BASE}/common-banner.jpg`,
    showWordmark: false,
    bodyHtml: contentRow(`
              <h1 class="lg-h1" style="margin:0 0 12px;font-size:26px;line-height:1.2;font-weight:800;color:${INK};">${esc(heading)}</h1>
              ${content}`),
    ctaLabel,
    ctaUrl,
    helpUrl: `${frontend}/support`,
    afterButtonHtml: footer || '',
  });
}

/**
 * G01/G04: sent to the recipient when a Gift is delivered, immediately for "Send Now" or by the scheduled-delivery job. Also used as-is for
 * LG Cards, whose token lives in `lg_cards`, hence `revealPath`. A2: says who it is from and the occasion, never the Gift; see
 * lib/email.giftReceived.js. `senderName` must be the name on the Gift (`sender_name ?? buyer_name`, as the reveal page shows it).
 */
export async function sendLgGiftReceivedEmail({ to, recipientName, senderName, secureToken, occasion, locale = 'nl', revealPath = 'gifts/reveal', idempotencyKey }) {
  const frontend = process.env.LG_FRONTEND_URL || 'http://localhost:3000'; // never FRONTEND_URL: that is the Locals Choice app
  const { subject, html, text } = buildGiftInviteEmail({
    phase: 'first', occasion, locale, senderName, recipientName,
    revealUrl: `${frontend}/${revealPath}/${secureToken}`,
    helpUrl: `${frontend}/support`,
  });
  return sendLgEmail({ to, subject, html, text, idempotencyKey });
}

/**
 * Receive Yourself + Gift Reveal (checkout brief 02, 30 Nov 2026): the Reveal-only link to the person the buyer named on Step 3. Never the
 * secure Gift link, QR code or Gift code (the buyer keeps the Gift). `?via=email` lets the share page count the first opening.
 */
export async function sendLgRevealShareEmail({ to, recipientName, senderName, shareToken, occasion = null, locale = 'nl', idempotencyKey }) {
  const frontend = process.env.LG_FRONTEND_URL || 'http://localhost:3000';
  const { subject, html, text } = buildRevealShareEmail({
    locale, senderName, recipientName, occasion,
    shareUrl: `${frontend}/reveal-share/${encodeURIComponent(shareToken)}?via=email`,
    helpUrl: `${frontend}/support`,
  });
  return sendLgEmail({ to, subject, html, text, idempotencyKey });
}

/**
 * Sent to the buyer right after a successful purchase — receipt only, not
 * the reveal link (that goes to the recipient, or the buyer opens it directly
 * from the confirmation page for "For Myself").
 *
 * Pre-launch 50-point check #17 fix — real, confirmed gap: this only ever
 * confirmed the Gift's title, nothing else — no Business name, no amount
 * paid, no order/payment reference, even though the confirmation this
 * checklist point requires ("clear confirmation showing the correct Gift,
 * Business, amount and order/payment reference") is the whole point of a
 * purchase receipt. All of that data was already available at the one
 * real call site (controllers/lg.webhook.controller.js) — just never
 * passed through. `reference` is Mollie's own payment id (the same value
 * Mollie's own checkout/receipt UI shows, and this project's admin refund
 * screens already use) — never the Gift's own redemption code
 * (`gift_id_public`), which is a credential, not a reference (see
 * lg.webhook.controller.js's own SEC-01 comment).
 */
export async function sendLgGiftBuyerReceiptEmail({
  to, buyerName, giftTitle, isGift, recipientName, deliveryMode, scheduledAt, cardStyle = 'classic',
  locationName, amountCents, valueCents, reference, locale = 'nl', idempotencyKey,
  // Review #22/#39 - the receipt lists the paid lines separately. `amountCents` stays the TOTAL charged; `cardFeeCents` is the Gift Service
  // on the order (lg_checkout_intents.service_fee_cents, a column with an old name), EUR 1.99 on every purchase since 23 Nov 2026.
  giftAmountCents = null, cardFeeCents = 0, videoFeeCents = 0, isValueGift = false,
  revealShareToken = null, // 23 Nov 2026: Self Receive + Gift Reveal - the Reveal-only share link (no QR / code)
  receiptCode = null, // Gift security (7 Dec 2026): a shared Gift's six-digit Receipt code, for a guest buyer (no Given page to see it)
}) {
  const safeLocale = SUPPORTED_LOCALES.includes(locale) ? locale : 'nl';
  const frontend = process.env.LG_FRONTEND_URL || 'http://localhost:3000';
  const giftAmount = giftAmountCents ?? Math.max(0, (amountCents ?? 0) - (cardFeeCents ?? 0) - (videoFeeCents ?? 0));
  const serviceFee = cardFeeCents ?? 0;

  const copy = safeLocale === 'en'
    ? { sent: (r) => `It has been sent to <strong>${r}</strong>.`, later: (r, d) => `It will be delivered to <strong>${r}</strong> on <strong>${d}</strong>.`, share: (r) => `You chose to share it yourself: find the gift link for <strong>${r}</strong> under Given in My Gifts.` }
    : { sent: (r) => `Het is verstuurd naar <strong>${r}</strong>.`, later: (r, d) => `Het wordt op <strong>${d}</strong> bezorgd bij <strong>${r}</strong>.`, share: (r) => `Je hebt gekozen om het zelf te delen: de cadeaulink voor <strong>${r}</strong> vind je onder Gegeven in Mijn cadeaus.` };
  let deliveryLine = null;
  if (isGift) {
    const who = escHtml(recipientName) || (safeLocale === 'en' ? 'the recipient' : 'de ontvanger'); // never `to`: that is the buyer's own address
    if (deliveryMode === 'scheduled' && scheduledAt) {
      deliveryLine = copy.later(who, emailDate(scheduledAt, safeLocale));
    } else if (deliveryMode === 'share') {
      deliveryLine = copy.share(who);
    } else {
      deliveryLine = copy.sent(who);
    }
  }

  const modernHtml = buildPurchaseConfirmedHtml({
    locale: safeLocale,
    buyerName,
    giftTitle,
    isValueGift,
    valueCents,
    businessName: locationName,
    isGift,
    recipientName,
    deliveryLine,
    giftAmountCents: giftAmount,
    serviceFeeCents: serviceFee,
    cardStyle,
    videoFeeCents: videoFeeCents ?? 0,
    totalCents: amountCents ?? giftAmount + serviceFee,
    reference,
    viewOrderUrl: `${frontend}/my-gifts/bought`,
    helpUrl: `${frontend}/support`,
    revealShareUrl: revealShareToken ? `${frontend}/reveal-share/${encodeURIComponent(revealShareToken)}` : null,
    receiptCode: isGift && deliveryMode === 'share' ? receiptCode : null,
  });
  return sendLgEmail({ to, subject: purchaseConfirmedSubject(giftTitle, safeLocale), html: modernHtml, idempotencyKey });
}

/**
 * A short review invitation, separate from redemption and never blocking it. Sent by jobs/lgReviewInvites.js a while after a verified full
 * redemption (brief §9, A2), to the Gift's holder.
 */
export async function sendLgReviewInviteEmail({ to, recipientName, locationName, reviewToken, locale = 'nl' }) {
  const t = LG_LABELS[SUPPORTED_LOCALES.includes(locale) ? locale : 'nl'];
  // Direct user bug fix (2026-09-15) — same wrong-app-redirect bug as
  // sendLgGiftReceivedEmail's own revealUrl just above: FRONTEND_URL is the
  // Locals Choice app, not LocalGifts.
  const reviewUrl = `${process.env.LG_FRONTEND_URL || 'http://localhost:3000'}/gifts/review/${reviewToken}`;

  const html = lgEmailShell({ locale,
    tagline: t.reviewSubject,
    bodyHtml: `
      <h2 style="font-size:18px;font-weight:600;margin:0 0 16px;">${t.reviewHeading(escHtml(recipientName))}</h2>
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:0;">${t.reviewBody(escHtml(locationName))}</p>
    `,
    ctaLabel: t.reviewCta,
    ctaUrl: reviewUrl,
  });

  const resend = getResend();
  const from   = `"Localgifts" <${getSenderAddress()}>`;

  const { data, error } = await resend.emails.send({ from, to, subject: t.reviewSubject, html });
  if (error) throw new Error(`[email] Resend error: ${error.message}`);
  return { messageId: data.id };
}

/**
 * Review-doc item 7 ("Gift Calendar") — sent by jobs/lgCalendarReminders.js
 * at the customer's own configured lead time (Settings → Gift reminders).
 * `momentName` is already the locale-resolved display name (holiday's
 * name_nl/name_en, or a personal date's own `name`) — this function doesn't
 * re-resolve it.
 */
export async function sendLgCalendarReminderEmail({ to, recipientName, momentName, daysRemaining, findGiftUrl, locale = 'nl' }) {
  const t = LG_LABELS[SUPPORTED_LOCALES.includes(locale) ? locale : 'nl'];
  const isToday = daysRemaining <= 0;
  const subject = isToday ? t.calendarReminderSubjectToday(momentName) : t.calendarReminderSubjectSoon(momentName, daysRemaining);
  const safeMoment = escHtml(momentName);
  const body = isToday ? t.calendarReminderBodyToday(safeMoment) : t.calendarReminderBodySoon(safeMoment, daysRemaining);

  const html = lgEmailShell({ locale,
    tagline: subject,
    bodyHtml: `
      <h2 style="font-size:18px;font-weight:600;margin:0 0 16px;">${t.calendarReminderHeading(escHtml(recipientName))}</h2>
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:0;">${body}</p>
    `,
    ctaLabel: t.calendarReminderCta,
    ctaUrl: findGiftUrl,
  });

  const resend = getResend();
  const from   = `"Localgifts" <${getSenderAddress()}>`;

  const { data, error } = await resend.emails.send({ from, to, subject, html });
  if (error) throw new Error(`[email] Resend error: ${error.message}`);
  return { messageId: data.id };
}

/**
 * Review-doc item 5 ("Modern Email Templates") E12 "Gift Revealed" — sent
 * once a recipient actually opens their reveal link for the first time
 * (services/lg.reveal.service.js:getRevealByToken, atomic `revealed_at`
 * check so a repeat visit never re-sends this). Distinct from
 * sendLgGiftReceivedEmail (E11), which invites them to open it in the
 * first place — this confirms what they got, same two-stage shape the
 * mockup itself draws (delivery email → reveal confirmation email).
 *
 * `valueLabel`/`validUntilLabel` are optional, same reasoning
 * sendLgGiftBuyerReceiptEmail's own `detailsRows` already established —
 * only an Offer vs. Value gift (and whether the gift has an expiry at all)
 * determines what's real to show; never fabricate a row the gift doesn't
 * actually have.
 */
export async function sendLgGiftRevealedEmail({
  to, recipientName, senderName, giftTitle, locationName, valueCents, expiresAt, viewUrl, locale = 'nl',
}) {
  const t = LG_LABELS[SUPPORTED_LOCALES.includes(locale) ? locale : 'nl'];

  let displaySender = senderName;
  if (!displaySender || displaySender.includes('@')) {
    displaySender = locale === 'en' ? 'Someone' : 'Iemand';
  }

  const valueLabel = valueCents != null ? euro(valueCents, locale === 'en' ? 'en' : 'nl') : null;
  const validUntilLabel = expiresAt ? emailDate(expiresAt, locale) : null;

  const detailsRows = [
    giftTitle ? `<tr><td style="padding:8px 0;color:#a1a1aa;">${t.revealedGiftLabel}</td><td style="padding:8px 0;text-align:right;font-weight:600;">${escHtml(giftTitle)}</td></tr>` : '',
    valueLabel ? `<tr><td style="padding:8px 0;color:#a1a1aa;border-top:1px solid #f0f0f0;">${t.revealedValueLabel}</td><td style="padding:8px 0;text-align:right;font-weight:600;border-top:1px solid #f0f0f0;">${valueLabel}</td></tr>` : '',
    validUntilLabel ? `<tr><td style="padding:8px 0;color:#a1a1aa;border-top:1px solid #f0f0f0;">${t.revealedValidUntilLabel}</td><td style="padding:8px 0;text-align:right;font-weight:600;border-top:1px solid #f0f0f0;">${validUntilLabel}</td></tr>` : '',
  ].filter(Boolean).join('');

  const html = lgEmailShell({ locale,
    tagline: t.revealedSubject,
    bodyHtml: `
      <h2 style="font-size:18px;font-weight:600;margin:0 0 16px;">${t.revealedHeading(escHtml(recipientName))}</h2>
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:0 0 16px;">${t.revealedBody(escHtml(displaySender), escHtml(locationName))}</p>
      ${detailsRows ? `<table style="width:100%;border-collapse:collapse;font-size:14px;">${detailsRows}</table>` : ''}
    `,
    ctaLabel: t.revealedCta,
    ctaUrl: viewUrl,
  });

  const resend = getResend();
  const from   = `"Localgifts" <${getSenderAddress()}>`;

  const { data, error } = await resend.emails.send({ from, to, subject: t.revealedSubject, html });
  if (error) throw new Error(`[email] Resend error: ${error.message}`);
  return { messageId: data.id };
}

/**
 * G02, review-doc item 5 E13 "Unopened Reminder": the one nudge for a Gift that was delivered but never opened. Sent by
 * jobs/lgUnopenedReminder.js, which claims `reminder_sent_at` before calling this. Same secrecy and builder as the first email.
 */
export async function sendLgUnopenedGiftReminderEmail({ to, recipientName, senderName, secureToken, occasion, locale = 'nl' }) {
  const frontend = process.env.LG_FRONTEND_URL || 'http://localhost:3000';
  const { subject, html, text } = buildGiftInviteEmail({
    phase: 'reminder', occasion, locale, senderName, recipientName,
    revealUrl: `${frontend}/gifts/reveal/${secureToken}`,
    helpUrl: `${frontend}/support`,
  });
  return sendLgEmail({ to, subject, html, text });
}

// ─── Merchant notifications (Phase 3, TASK 8) ─────────────────────────────────
// Sent to the business Owner (see services/business.notificationPreferences.
// service.js's doc comment for the recipient-resolution reasoning), gated by
// that business's own stored preference toggle — never sent unconditionally.
// Reuses lgEmailShell/LG_LABELS for branding consistency with the other LG
// emails above; sendPayoutPaidEmail (the closest existing MERCHANT email,
// not a customer one) is the style precedent for money formatting and the
// non-blocking fire-and-forget calling convention each trigger point uses.

/**
 * sale.paid (spec §11) — a new gift purchase at one of this merchant's
 * locations. Preference-gated on `sale_paid`; caller resolves the
 * recipient/locale via business.notificationPreferences.service.js before
 * calling this.
 */
/**
 * Review-doc item 5 ("Modern Email Templates") E16 "Business Update" —
 * sent once by jobs/lgBusinessUpdateDigest.js per debounced batch, never
 * per individual admin field save (see services/businessUpdateQueue.
 * service.js's own header comment for the full design).
 *
 * `updates` — array of `{ entityType: 'location'|'gift', entityLabel,
 * fieldChanges: { [field]: { label_en, label_nl, before, after } } }`,
 * exactly services/businessUpdateQueue.service.js:getPendingUpdatesForPartner's
 * own row shape (minus bookkeeping columns) — grouped one section per
 * entity, each field rendered as "Label: before → after".
 */
export async function sendLgBusinessUpdateEmail({ to, ownerName, updates, locale = 'nl' }) {
  const isEn = SUPPORTED_LOCALES.includes(locale) && locale === 'en';
  const t = LG_LABELS[isEn ? 'en' : 'nl'];
  const labelKey = isEn ? 'label_en' : 'label_nl';

  const sections = (updates ?? []).map((update) => {
    const entityHeading = update.entityType === 'gift'
      ? t.businessUpdateEntityGift(escHtml(update.entityLabel))
      : t.businessUpdateEntityLocation;

    const rows = Object.values(update.fieldChanges ?? {})
      .map((change) => `<tr><td style="padding:6px 0;color:#52525b;">${escHtml(change[labelKey])}</td><td style="padding:6px 0;text-align:right;"><span style="color:#a1a1aa;text-decoration:line-through;">${escHtml(change.before)}</span> → <strong>${escHtml(change.after)}</strong></td></tr>`)
      .join('');

    if (!rows) return '';
    return `
      <h3 style="font-size:14px;font-weight:700;margin:20px 0 8px;color:#18181b;">${entityHeading}</h3>
      <table style="width:100%;border-collapse:collapse;font-size:14px;">${rows}</table>
    `;
  }).filter(Boolean).join('');

  const html = lgEmailShell({ locale,
    tagline: t.businessUpdateTagline,
    bodyHtml: `
      <h2 style="font-size:18px;font-weight:600;margin:0 0 16px;">${t.businessUpdateHeading(escHtml(ownerName))}</h2>
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:0;">${t.businessUpdateIntro}</p>
      ${sections}
    `,
  });

  const resend = getResend();
  const from   = `"Localgifts" <${getSenderAddress()}>`;

  const { data, error } = await resend.emails.send({ from, to, subject: t.businessUpdateSubject, html });
  if (error) throw new Error(`[email] Resend error: ${error.message}`);
  return { messageId: data.id };
}

/**
 * Pre-launch QA fix (point 27, "Complete money flow") — LG equivalent of
 * sendPayoutPaidEmail (LC's own), reusing the LG email shell/branding
 * instead of LC's.
 *
 * Client doc "LG - Review" point 4 ("Main language must control the
 * complete account experience") — this used to be plain hardcoded English
 * regardless of the business's chosen locale, explicitly disclosed at the
 * time as a scope trim. Now uses the same LG_LABELS NL/EN split every
 * sibling merchant-notification email in this file already uses.
 */
export async function sendLgPayoutPaidEmail({ to, name, amountCents, reference, periodFrom, periodTo, paidAt = null, locale = 'nl', idempotencyKey }) {
  // Review #22/#39 - the new "Your payout has been sent" design.
  {
    const safeLocale = SUPPORTED_LOCALES.includes(locale) ? locale : 'nl';
    const appUrl = process.env.LG_BUSINESS_APP_URL || process.env.LG_FRONTEND_URL || 'http://localhost:3000';
    const html = buildPayoutHtml({
      locale: safeLocale,
      name: name && name !== 'there' ? name : null,
      amountCents,
      paidAt,
      reference,
      viewUrl: `${appUrl}/business/more/payouts`,
      helpUrl: `${appUrl}/business/more/help`,
    });
    return sendLgEmail({ to, subject: payoutSubject(safeLocale), html, idempotencyKey });
  }
}

export async function sendLgNewSaleEmail({ to, ownerName, giftTitle, amountCents, locale = 'nl', idempotencyKey }) {
  const t = LG_LABELS[SUPPORTED_LOCALES.includes(locale) ? locale : 'nl'];
  const amountLabel = euro(amountCents, locale === 'en' ? 'en' : 'nl');

  const html = lgEmailShell({ locale,
    tagline: t.newSaleSubject(giftTitle),
    bodyHtml: `
      <h2 style="font-size:18px;font-weight:600;margin:0 0 16px;">${t.newSaleHeading(escHtml(ownerName))}</h2>
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:0;">${t.newSaleBody(escHtml(giftTitle), amountLabel)}</p>
    `,
  });

  return sendLgEmail({ to, subject: t.newSaleSubject(giftTitle), html, idempotencyKey });
}

/**
 * gift.redeemed (spec §11) — after a committed redemption (partial or
 * full — see services/lg.scan.service.js's wiring comment for why both
 * count). Preference-gated on `gift_redeemed`.
 */
/**
 * Review #22/#39 - "You've used €20 of your Gift": sent to the recipient (or the buyer, for a Gift bought for
 * themselves) after a PARTIAL redemption of a Value Gift. The business name, city and photo are looked up from
 * the Gift instance so the caller only passes what changed.
 */
export async function sendLgGiftBalanceEmail({ to, instanceId, usedCents, remainingCents, locale = 'nl' }) {
  const safeLocale = SUPPORTED_LOCALES.includes(locale) ? locale : 'nl';
  const { data } = await supabaseAdmin
    .from('gift_instances')
    .select('location:locations(name, images, city:cities(name))')
    .eq('id', instanceId)
    .maybeSingle();
  const photo = (data?.location?.images ?? []).find((u) => typeof u === 'string' && /^https:\/\//.test(u)) ?? null;
  const lgFrontend = process.env.LG_FRONTEND_URL || 'http://localhost:3000';

  const html = buildBalanceUpdateHtml({
    locale: safeLocale,
    businessName: data?.location?.name ?? null,
    city: data?.location?.city?.name ?? null,
    thumbUrl: photo,
    usedCents,
    remainingCents,
    viewUrl: `${lgFrontend}/my-gifts/${instanceId}`,
    helpUrl: `${lgFrontend}/support`,
  });

  const resend = getResend();
  const from   = `"Localgifts" <${getSenderAddress()}>`;
  const { data: sent, error } = await resend.emails.send({ from, to, subject: balanceUpdateSubject(usedCents, safeLocale), html });
  if (error) throw new Error(`[email] Resend error: ${error.message}`);
  return { messageId: sent.id };
}

export async function sendLgGiftRedeemedEmail({ to, ownerName, giftTitle, redeemedAmountCents, locale = 'nl' }) {
  const t = LG_LABELS[SUPPORTED_LOCALES.includes(locale) ? locale : 'nl'];
  // An Offer has no monetary value to report (redeemedAmountCents is null), so its email names no amount.
  const amountLabel = redeemedAmountCents != null ? euro(redeemedAmountCents, locale === 'en' ? 'en' : 'nl') : null;

  const html = lgEmailShell({ locale,
    tagline: t.redeemedSubject(giftTitle),
    bodyHtml: `
      <h2 style="font-size:18px;font-weight:600;margin:0 0 16px;">${t.redeemedHeading(escHtml(ownerName))}</h2>
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:0;">${t.redeemedBody(escHtml(giftTitle), amountLabel)}</p>
    `,
  });

  const resend = getResend();
  const from   = `"Localgifts" <${getSenderAddress()}>`;

  const { data, error } = await resend.emails.send({ from, to, subject: t.redeemedSubject(giftTitle), html });
  if (error) throw new Error(`[email] Resend error: ${error.message}`);
  return { messageId: data.id };
}

/**
 * delivery.failed (spec §11) — after a failed delivery attempt (gift
 * itself stays valid/retryable — see lg.webhook.service.js's
 * markGiftInstanceDeliveryFailed). Preference-gated on `delivery_failed`.
 */
export async function sendLgDeliveryFailedEmail({ to, ownerName, giftTitle, recipientEmail, failureReason, willRetry = false, locale = 'nl' }) {
  const t = LG_LABELS[SUPPORTED_LOCALES.includes(locale) ? locale : 'nl'];

  const html = lgEmailShell({ locale,
    tagline: t.deliveryFailedSubject(giftTitle),
    bodyHtml: `
      <h2 style="font-size:18px;font-weight:600;margin:0 0 16px;">${t.deliveryFailedHeading(escHtml(ownerName))}</h2>
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:0 0 12px;">${t.deliveryFailedBody(escHtml(giftTitle), escHtml(recipientEmail), willRetry)}</p>
      ${failureReason ? `<p style="font-size:13px;line-height:1.5;margin:0;">${t.deliveryFailedReason(escHtml(failureReason))}</p>` : ''}
    `,
  });

  const resend = getResend();
  const from   = `"Localgifts" <${getSenderAddress()}>`;

  const { data, error } = await resend.emails.send({ from, to, subject: t.deliveryFailedSubject(giftTitle), html });
  if (error) throw new Error(`[email] Resend error: ${error.message}`);
  return { messageId: data.id };
}

/**
 * Direct user request — admin's "Notify sender" action on a delivery-failed
 * instance (`/admin/lg`'s Attention tab → gift instance detail). Addressed
 * to the BUYER (whoever bought/sent the Gift), the one person who can
 * actually supply a corrected recipient address — `sendLgDeliveryFailedEmail`
 * above notifies the BUSINESS owner instead, a different audience with a
 * different action available to them (nothing they can do about a wrong
 * recipient email).
 */
export async function sendLgDeliveryFailedBuyerAlertEmail({ to, buyerName, giftTitle, recipientEmail, locale = 'nl' }) {
  const t = LG_LABELS[SUPPORTED_LOCALES.includes(locale) ? locale : 'nl'];

  const html = lgEmailShell({ locale,
    tagline: t.buyerDeliveryAlertSubject(giftTitle),
    bodyHtml: `
      <h2 style="font-size:18px;font-weight:600;margin:0 0 16px;">${t.buyerDeliveryAlertHeading(escHtml(buyerName))}</h2>
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:0 0 12px;">${t.buyerDeliveryAlertBody(escHtml(giftTitle), escHtml(recipientEmail))}</p>
      <p style="font-size:14px;color:#52525b;line-height:1.6;margin:0;">${t.buyerDeliveryAlertCta()}</p>
    `,
  });

  const resend = getResend();
  const from   = `"Localgifts" <${getSenderAddress()}>`;

  const { data, error } = await resend.emails.send({ from, to, subject: t.buyerDeliveryAlertSubject(giftTitle), html });
  if (error) throw new Error(`[email] Resend error: ${error.message}`);
  return { messageId: data.id };
}

/**
 * weekly.summary (spec §11, Phase 3, TASK 9) — the fourth and last of the
 * merchant notifications §9 groups together, sent by jobs/lgWeeklySummary.js.
 * Preference-gated on `weekly_summary`. Digest content (which metrics are
 * included, and why) is decided in that job file, not here — this function
 * just renders whatever numbers it's given.
 */
export async function sendLgWeeklySummaryEmail({
  to, ownerName, periodStart, periodEnd,
  salesCount, revenueCents, redemptionsCount, deliveryFailuresCount, reviewsCount,
  locale = 'nl', idempotencyKey,
}) {
  const t = LG_LABELS[SUPPORTED_LOCALES.includes(locale) ? locale : 'nl'];
  const periodLabel = `${emailDate(periodStart, locale, 'dd MMM')} – ${emailDate(periodEnd, locale)}`;
  const revenueLabel = euro(revenueCents, locale === 'en' ? 'en' : 'nl');

  const rows = [
    [t.weeklySummaryRows.sales, salesCount],
    [t.weeklySummaryRows.revenue, revenueLabel],
    [t.weeklySummaryRows.redemptions, redemptionsCount],
    [t.weeklySummaryRows.deliveryFailures, deliveryFailuresCount],
    [t.weeklySummaryRows.reviews, reviewsCount],
  ];

  const tableRows = rows.map(([label, value], i) => /* html */ `
    <tr>
      <td style="padding:8px 0;color:#a1a1aa;${i > 0 ? 'border-top:1px solid #f0f0f0;' : ''}">${label}</td>
      <td style="padding:8px 0;text-align:right;font-weight:600;${i > 0 ? 'border-top:1px solid #f0f0f0;' : ''}">${value}</td>
    </tr>`).join('');

  const html = lgEmailShell({ locale,
    tagline: t.weeklySummarySubject,
    bodyHtml: `
      <h2 style="font-size:18px;font-weight:600;margin:0 0 16px;">${t.weeklySummaryHeading(escHtml(ownerName))}</h2>
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:0 0 20px;">${t.weeklySummaryIntro(periodLabel)}</p>
      <table style="width:100%;border-collapse:collapse;margin:0 0 8px;font-size:14px;">${tableRows}</table>
    `,
    footer: t.weeklySummaryFooter,
  });

  return sendLgEmail({ to, subject: t.weeklySummarySubject, html, idempotencyKey });
}

/**
 * Home Delivery (migration 227): a recipient asked for delivery. Time-critical (15-minute answer), so never preference-gated. Holds no
 * address or phone: the restaurant opens its existing Gift Journey (Sales) to see the request and answer it.
 */
export async function sendLgDeliveryRequestEmail({ to, ownerName, businessName, request, locale = 'nl', idempotencyKey }) {
  const nl = locale !== 'en';
  const lgFrontend = process.env.LG_FRONTEND_URL || 'http://localhost:3000';
  const deadline = new Intl.DateTimeFormat(nl ? 'nl-NL' : 'en-GB', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit' }).format(new Date(request.expires_at));
  const when = `${request.preferred_date} ${request.window_start}–${request.window_end}`;
  const subject = nl ? `Nieuw bezorgverzoek — reageer vóór ${deadline}` : `New delivery request — respond before ${deadline}`;
  const html = lgEmailShell({
    locale: nl ? 'nl' : 'en',
    tagline: subject,
    bodyHtml: `
      <h2 style="font-size:18px;font-weight:600;margin:0 0 16px;">${nl ? `Hallo ${escHtml(ownerName ?? '')},` : `Hi ${escHtml(ownerName ?? '')},`}</h2>
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:0 0 12px;">${nl
        ? `Er is een bezorgverzoek voor een Gift van ${escHtml(businessName ?? '')}: ${escHtml(when)}.`
        : `There is a delivery request for a Gift from ${escHtml(businessName ?? '')}: ${escHtml(when)}.`}</p>
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:0;"><strong>${nl ? `Accepteer of annuleer vóór ${deadline}.` : `Accept or cancel before ${deadline}.`}</strong> ${nl
        ? 'Daarna vervalt alleen het verzoek; de betaalde Gift blijft geldig.'
        : 'After that only the request expires; the paid Gift stays valid.'}</p>
    `,
    ctaLabel: nl ? 'Bekijk het verzoek' : 'View the request',
    ctaUrl: `${lgFrontend}/business/sales?delivery=1`,
  });
  return sendLgEmail({ to, subject, html, idempotencyKey });
}

/** A4 order status messages (business + recipient). Plain, short, existing LocalGifts email shell; no Gift content beyond the order. */
export async function sendLgDeliveryStatusEmail({ to, locale = 'nl', subject, heading, body, ctaLabel, ctaUrl, idempotencyKey }) {
  const html = lgEmailShell({
    locale: locale === 'en' ? 'en' : 'nl',
    tagline: subject,
    bodyHtml: `
      <h2 style="font-size:18px;font-weight:600;margin:0 0 16px;">${escHtml(heading)}</h2>
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:0;">${escHtml(body)}</p>
    `,
    ctaLabel,
    ctaUrl,
  });
  return sendLgEmail({ to, subject, html, idempotencyKey });
}

/**
 * Admin notice (LG.pdf point 4, 30 Nov 2026; jobs/lgCalendarDateGapsNotice.js): Gift Calendar occasions whose date is entered per year and
 * that have no date yet for the checked year(s). Dutch only (an internal Admin email). `items` = lib/calendarDateGaps.js items.
 */
export async function sendLgAdminCalendarDateGapsEmail({ to, items, checkedYears, adminUrl, reminder = false, idempotencyKey }) {
  const n = items.length;
  const subject = `Giftkalender: ${n} ${n === 1 ? 'gelegenheid' : 'gelegenheden'} zonder datum${reminder ? ' (herinnering)' : ''}`;
  const rows = items.map((i) => {
    const name = i.name_en && i.name_en !== i.name_nl ? `${i.name_nl} (${i.name_en})` : i.name_nl;
    return `<li style="margin:0 0 6px;"><strong>${escHtml(name)}</strong>: ${escHtml(i.missing_years.join(', '))}</li>`;
  }).join('');
  const html = lgEmailShell({
    locale: 'nl',
    tagline: subject,
    bodyHtml: `
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:0 0 12px;">Deze gelegenheden krijgen hun datum per jaar van Admin. Zonder datum verschijnen ze dat jaar niet in de Giftkalender van klanten (gecontroleerd: ${escHtml(checkedYears.join(' en '))}).</p>
      <ul style="font-size:15px;color:#3d4156;line-height:1.5;margin:0 0 12px;padding-left:20px;">${rows}</ul>
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:0;">Vul de datums in bij Giftkalender in Admin. Zolang er datums ontbreken, sturen we deze herinnering één keer per week.</p>
    `,
    ctaLabel: 'Datums toevoegen',
    ctaUrl: adminUrl,
  });
  return sendLgEmail({ to, subject, html, idempotencyKey });
}

const CONTACT_CONSENT_COPY = {
  nl: {
    subject: (b) => `Bevestig je aanmelding voor e-mail van ${b}`,
    heading: 'Bevestig je e-mailadres',
    body: (b, f) => `Je hebt aangegeven dat je af en toe iets leuks van ${b} wilt ontvangen (${f}). Bevestig je e-mailadres met de knop hieronder. Pas daarna deelt LocalGifts je e-mailadres en contactvoorkeur met deze zaak.`,
    ignore: 'Heb je dit niet aangevraagd? Dan hoef je niets te doen: zonder bevestiging wordt niets gedeeld.',
    cta: 'Bevestig mijn aanmelding',
    unsub: 'Afmelden',
    freq: { weekly: 'maximaal eens per week', monthly: 'maximaal eens per maand', quarterly: 'maximaal eens per kwartaal' },
  },
  en: {
    subject: (b) => `Confirm your sign-up for email from ${b}`,
    heading: 'Confirm your email address',
    body: (b, f) => `You told us you would like something nice from ${b} now and then (${f}). Confirm your email address with the button below. Only then does LocalGifts share your email address and contact preference with this business.`,
    ignore: 'Did not ask for this? Then there is nothing to do: without confirmation nothing is shared.',
    cta: 'Confirm my sign-up',
    unsub: 'Unsubscribe',
    freq: { weekly: 'at most once a week', monthly: 'at most once a month', quarterly: 'at most once a quarter' },
  },
};

/**
 * Haarlem pilot Q04 (services/lg.contactConsent.service.js): the double opt-in email for a business's email permission. The only email
 * this feature sends; no marketing is sent by LocalGifts. Carries the secure no-login unsubscribe link for this one business.
 */
export async function sendLgContactConsentVerifyEmail({ to, businessName, frequency, verifyToken, unsubscribeToken, locale = 'nl' }) {
  const lang = locale === 'en' ? 'en' : 'nl';
  const c = CONTACT_CONSENT_COPY[lang];
  const frontend = process.env.LG_FRONTEND_URL || 'http://localhost:3000';
  const confirmUrl = `${frontend}/contact-preferences/confirm?token=${encodeURIComponent(verifyToken)}`;
  const unsubUrl = `${frontend}/contact-preferences/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`;
  const para = (txt) => `<p style="font-size:16px;color:#3d4156;line-height:1.55;margin:0 0 14px;">${txt}</p>`;
  const html = lgEmailShell({
    locale: lang,
    tagline: c.heading,
    bodyHtml: `${para(c.body(escHtml(businessName), c.freq[frequency] ?? ''))}${para(c.ignore)}`,
    ctaUrl: confirmUrl,
    ctaLabel: c.cta,
    footer: `<a href="${unsubUrl}" style="color:#9096aa;text-decoration:underline;">${c.unsub}</a>`,
  });
  return sendLgEmail({ to, subject: c.subject(businessName), html });
}

/**
 * LocalGifts Selected · Haarlem 30 (client, 28 Dec 2026): Partnerteam notice that a prospect business replied to its personal
 * invitation. Deliberately carries no contact details and no invitation link: staff open the reply in Admin.
 */
export async function sendLgSelectedReplyEmail({ to, businessName, kind, ideas = 0, offerMonths = null, isTest = false, adminUrl, idempotencyKey }) {
  const what = kind === 'callback' ? 'vraagt om teruggebeld te worden'
    : kind === 'interest' ? `heeft interesse in het persoonlijke aanbod${offerMonths ? ` (${offerMonths} maanden cadeau)` : ''}`
      : `reageerde op de uitnodiging (${ideas} ${ideas === 1 ? 'idee' : 'ideeën'} om te bespreken)`;
  const headline = kind === 'callback' ? 'wil teruggebeld worden' : kind === 'interest' ? 'heeft interesse in het aanbod' : 'heeft gereageerd';
  const subject = `${isTest ? '[TEST] ' : ''}Selected: ${businessName} ${headline}`;
  const html = lgEmailShell({
    locale: 'nl',
    tagline: subject,
    bodyHtml: `
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:0 0 12px;"><strong>${escHtml(businessName)}</strong> ${escHtml(what)}.</p>
      ${isTest ? '<p style="font-size:15px;color:#b45309;line-height:1.6;margin:0 0 12px;">Dit is een testlink, geen echte reactie.</p>' : ''}
      <p style="font-size:15px;color:#52525b;line-height:1.6;margin:0;">Bekijk de reactie en de contactgegevens in Admin. Een reactie is nog geen aanmelding, abonnement of betaling.</p>
    `,
    ctaLabel: 'Reactie bekijken',
    ctaUrl: adminUrl,
  });
  return sendLgEmail({ to, subject, html, idempotencyKey });
}

/**
 * Selected · Haarlem 30 Mailbeheer (client package, 30 Dec 2026): one personal invitation email with inline (Content-ID) artwork.
 * Returns the provider's answer instead of throwing, so the caller can tell "refused" (nothing was sent) from "no clear answer".
 * outcome: 'accepted' | 'rejected' (validation-type error, certainly not sent) | 'unknown' (network, timeout, 5xx, rate limit).
 */
export async function sendSelectedInvitationEmail({ fromName, to, subject, html, text, replyTo, attachments = [], idempotencyKey, messageId }) {
  const address = process.env.SELECTED_MAIL_FROM || getSenderAddress();
  try {
    const { data, error } = await getResend().emails.send({
      from: `"${String(fromName).replace(/["\r\n]/g, '')}" <${address}>`,
      to: [to], subject, html, text, replyTo,
      headers: messageId ? { 'Message-ID': messageId } : undefined,
      attachments: attachments.map((a) => ({ filename: a.filename, content: a.content, contentType: a.contentType, contentId: a.cid })),
    }, idempotencyKey ? { idempotencyKey } : undefined);
    if (!error) return { outcome: 'accepted', id: data?.id ?? null };
    const code = Number(error.statusCode);
    const certain = Number.isInteger(code) && code >= 400 && code < 500 && code !== 408 && code !== 409 && code !== 429;
    return { outcome: certain ? 'rejected' : 'unknown', error: `${error.name || 'error'}: ${error.message || ''}`.slice(0, 300) };
  } catch (err) {
    return { outcome: 'unknown', error: String(err?.message || err).slice(0, 300) };
  }
}
