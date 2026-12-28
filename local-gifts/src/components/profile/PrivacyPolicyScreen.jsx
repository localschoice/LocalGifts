'use client';

/**
 * Privacy policy — direct user request (2026-09-21): the Settings screen's
 * "Privacy policy" row was a permanent, inert "Coming soon" placeholder
 * (`docs/KNOWN_ISSUES.md` #30: "no Terms, Privacy, or Cookies page exists
 * anywhere in this app... writing placeholder legal text isn't this task's
 * call to make"). The user has now explicitly asked for it to be built.
 *
 * Every factual claim below was verified against this app's REAL code and
 * schema before writing it — not generic SaaS privacy-policy boilerplate.
 * Specifically checked: `profiles`/`customer_preferences`/`active_addresses`/
 * `saved_addresses`/`gift_instances`/`gift_redemptions`/`gift_reviews`/
 * `likes`/`lg_customer_settings` migrations, `BACKEND/lib/mollie.js`,
 * `BACKEND/lib/email.js` (Resend), `BACKEND/services/geocode.service.js`
 * (Nominatim, backend-proxied), `account-deletion.service.js` (the real
 * admin-reviewed deletion flow), and a full read of `local-gifts/src/app/
 * layout.js` + a repo-wide grep for analytics/tracking scripts (none
 * found — no Google Analytics/Meta Pixel/PostHog/Sentry/etc. anywhere).
 *
 * Correction, direct user question ("do we have it?", 2026-09-21): §3
 * originally said marketing emails ARE sent when opted in — checked, and
 * that's inaccurate. `lg_customer_settings.notify_marketing` is stored but
 * nothing in the backend ever reads it to send anything; no marketing
 * email/campaign system exists at all. Fixed to state plainly that no
 * marketing emails are sent, matching the toggle's removal from Settings/
 * PrivacyChoicesScreen.jsx in the same round.
 *
 * Second correction, direct user report (2026-09-22): §2 wrongly said
 * account registration could happen "via Google sign-in" — the backend has
 * dead/unused code for a Google OAuth path (`handleGoogleSession()`,
 * `customer.auth.service.js`), but confirmed by grepping the whole
 * frontend that no Google sign-in button or UI exists anywhere a real
 * customer could reach; the earlier research summary conflated backend
 * code existing with the feature being real and user-facing. Fixed to
 * state plainly that registration is direct (email/password) only.
 *
 * One real, disclosed gap this page does NOT paper over: no registered
 * legal entity (company name/KvK number/address) exists anywhere in this
 * codebase to cite as the data controller — confirmed by a repo-wide
 * search. This page names "LocalGifts" (the same brand name used
 * everywhere else in the app) as the service, without inventing a fake
 * B.V./KvK number. The project owner should add the real registered-entity
 * details once available; flagged in this same session's chat reply, not
 * hidden in the UI.
 *
 * Direct user follow-up (2026-09-22): the former §8 "Contact" section (no
 * live support/contact channel exists — `SupportScreen.jsx`'s own
 * established finding) was REMOVED rather than shown as a disclosed gap —
 * direct instruction, same round as un-linking the incomplete Terms of Use
 * page from the Home footer: this page should read as complete, not carry
 * a visible "still missing" section. §7 "Your rights" no longer refers
 * forward to it either. The underlying gap (no contact channel exists) is
 * still real and still true — it's just no longer called out AS a section
 * on this specific page; it stays documented in `docs/KNOWN_ISSUES.md` #19
 * and in `SupportScreen.jsx`'s own header comment.
 *
 * NL translation, direct user request (2026-09-22) — every string routed
 * through `t(key, fallback)` with a real `legal.privacy.*` entry in both
 * `src/lib/i18n/en.js`/`nl.js`, same convention every other screen in this
 * app already uses (not routed through the LG CMS — this content isn't
 * business-editable copy like a Gift description, it's fixed legal text,
 * same posture as `footer.*`/`profile.*` etc.).
 */
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { ShieldCheck } from 'lucide-react';
import { PageHeader } from '@/components/customer/PageHeader';
import { useLocalization } from '@/providers/LocalizationProvider';

const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
};
const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.05 } },
};

const SECTIONS = [
  {
    titleKey: 'legal.privacy.s1.title', titleFallback: '1. Who this is about',
    body: [
      { key: 'legal.privacy.s1.p1', fallback: 'This policy covers LocalGifts, the gift-discovery, buying and redemption service you are using now. It applies to anyone who creates an account, buys or receives a Gift, or otherwise uses the app.' },
    ],
  },
  {
    titleKey: 'legal.privacy.s2.title', titleFallback: '2. Information we collect',
    body: [
      { key: 'legal.privacy.s2.p1', fallback: 'Account information: your name, email address and language preference, collected when you register.' },
      { key: 'legal.privacy.s2.p2', fallback: 'Location: if you allow it, your device’s coordinates are used to show nearby places and Gifts. If you confirm an address, it is stored as your current address (a precise street-level location) so it carries over between visits; it is cleared automatically when you sign out. We do not keep a history of past locations.' },
      { key: 'legal.privacy.s2.p3', fallback: 'Gifts and orders: when you buy, send, receive or redeem a Gift, we store the buyer and recipient details you provide (name, email, and any personal message), the Gift’s value and status, and a record of each redemption.' },
      { key: 'legal.privacy.s2.p4', fallback: 'Reviews and favourites: any review you leave, and any Gift or place you save as a favourite.' },
      { key: 'legal.privacy.s2.p5', fallback: 'Preferences: your notification settings (see “Your privacy choices” in Settings).' },
    ],
  },
  {
    titleKey: 'legal.privacy.s3.title', titleFallback: '3. How we use this information',
    body: [
      { key: 'legal.privacy.s3.p1', fallback: 'To create and operate your account, process purchases and payments, deliver and let you redeem Gifts, and show you relevant nearby places.' },
      { key: 'legal.privacy.s3.p2', fallback: 'To send you transactional messages: order confirmations, delivery and redemption updates.' },
      { key: 'legal.privacy.s3.p3', fallback: 'We do not currently send marketing emails, and we do not use your data for advertising or run any analytics or tracking scripts in this app — there is no Google Analytics, Meta Pixel, or similar tool collecting your behaviour here.' },
    ],
  },
  {
    titleKey: 'legal.privacy.s4.title', titleFallback: '4. Who we share it with',
    body: [
      { key: 'legal.privacy.s4.p1', fallback: 'Supabase hosts our database and handles secure sign-in; it processes the data described above on our behalf.' },
      { key: 'legal.privacy.s4.p2', fallback: 'Mollie processes payments (iDEAL, card, etc.). We never see or store your full card or bank details — Mollie handles those directly.' },
      { key: 'legal.privacy.s4.p3', fallback: 'Resend delivers our transactional emails (account, order and delivery notifications).' },
      { key: 'legal.privacy.s4.p4', fallback: 'OpenStreetMap (via our own backend, never directly from your browser) helps turn coordinates into a readable address when you use location features.' },
      { key: 'legal.privacy.s4.p6', fallback: 'Businesses where you redeem a Gift: when you redeem a Gift with your LocalGifts account, that business sees your name, when you redeemed Gifts there, how many and the redeemed value in its customer overview. The business only sees your email address if you sign up for email from that business yourself; that is a separate choice you can withdraw at any time.' },
      { key: 'legal.privacy.s4.p5', fallback: 'We do not sell your data, and we do not share it with advertisers or data brokers.' },
    ],
  },
  {
    titleKey: 'legal.privacy.s5.title', titleFallback: '5. Cookies and local storage',
    body: [
      { key: 'legal.privacy.s5.p1', fallback: 'We do not use tracking or advertising cookies. Your sign-in session is kept in your browser’s local storage (not a cookie) so you stay signed in. A few in-progress screens (like an unfinished Gift or search filters) are kept temporarily in your browser to make the app feel responsive — this data never leaves your device.' },
    ],
  },
  {
    titleKey: 'legal.privacy.s6.title', titleFallback: '6. How long we keep your information, and deleting your account',
    body: [
      { key: 'legal.privacy.s6.p1', fallback: 'You can request account deletion at any time from Settings → Privacy choices. This is reviewed rather than instant: once approved, your account and profile are permanently removed. Purchase and payment records are kept for accounting purposes as required by law, but are anonymised — no longer linked to your name or email.' },
      { key: 'legal.privacy.s6.p2', fallback: 'Invitation responses (RSVP): a guest’s answer is deleted 30 days after the event. For an invitation without a date it is kept for at most 12 months. If the host cancels the invitation, the answers are deleted after 30 days; if the host deletes it, at once.' },
    ],
  },
  {
    titleKey: 'legal.privacy.s7.title', titleFallback: '7. Your rights',
    body: [
      { key: 'legal.privacy.s7.p1', fallback: 'You can review and update your name and language at any time from Account details, manage your notification preferences from Settings, and request account deletion as described above.' },
    ],
  },
  {
    titleKey: 'legal.privacy.s8.title', titleFallback: '8. Changes to this policy',
    body: [
      { key: 'legal.privacy.s8.p1', fallback: 'If how we handle your information changes meaningfully, we’ll update this page.' },
    ],
  },
];

export function PrivacyPolicyScreen() {
  const router = useRouter();
  const { t } = useLocalization();

  return (
    // Direct user bug fix (2026-09-22) — this used to stay a fixed
    // `max-w-lg` mobile-width column on every screen size, leaving a wide
    // desktop viewport mostly empty around one narrow centered strip of
    // text. `lg:` now widens the page and lays the section cards out as a
    // real two-column grid (matches ProfileScreen.jsx's own established
    // "use the space" desktop treatment) instead of one long column of
    // short cards.
    <div className="mx-auto w-full max-w-lg pb-8 lg:max-w-4xl lg:pb-16">
      <PageHeader onBack={() => router.back()}>
        <h1 className="text-center text-sm font-medium lg:text-base">{t('legal.privacy.page_title', 'Privacy policy')}</h1>
      </PageHeader>

      <motion.div
        variants={staggerContainer}
        initial="hidden"
        animate="visible"
        className="space-y-5 p-4 lg:grid lg:grid-cols-2 lg:gap-5 lg:space-y-0 lg:p-8"
      >
        <motion.div variants={fadeUp} className="flex items-start gap-2 rounded-2xl bg-accent px-3.5 py-2.5 text-xs text-muted-foreground lg:col-span-2 lg:text-sm">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          {t('legal.privacy.badge', 'This describes exactly what LocalGifts collects and does with your information — nothing more.')}
        </motion.div>

        {SECTIONS.map((section) => (
          <motion.div key={section.titleKey} variants={fadeUp} className="rounded-2xl bg-background p-4 shadow-sm ring-1 ring-black/5 lg:p-5">
            <h2 className="mb-2 text-sm font-semibold lg:text-base">{t(section.titleKey, section.titleFallback)}</h2>
            <div className="space-y-1.5">
              {section.body.map((paragraph) => (
                <p key={paragraph.key} className="text-xs leading-relaxed text-muted-foreground lg:text-sm">{t(paragraph.key, paragraph.fallback)}</p>
              ))}
            </div>
          </motion.div>
        ))}
      </motion.div>
    </div>
  );
}
