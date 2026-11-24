'use client';

/**
 * Cookies policy — direct user request (2026-09-22): the Home footer
 * (HomeFooter.jsx) links "Terms", "Privacy" and "Cookies", but only
 * "Privacy" opened a real page — the other two were plain, non-interactive
 * text (`docs/KNOWN_ISSUES.md` #30: no such pages existed anywhere).
 *
 * Content is the SAME real, verified inventory PrivacyPolicyScreen.jsx's
 * own §5 already drew from (re-checked here, not assumed carried over
 * correctly): a full read of `local-gifts/src/app/layout.js` and a
 * repo-wide grep for analytics/tracking scripts found none (no Google
 * Analytics, Meta Pixel, PostHog, Sentry, Hotjar, etc.), and every client-
 * side storage use is enumerated directly from the store files themselves
 * (`lib/supabase/client.js`, `stores/discoverStore.js`, `stores/
 * giveStore.js`, `stores/giftWizardStore.js`, `stores/
 * guestFavoritesStore.js`, `stores/locationStore.js`, `stores/
 * redeemPinStore.js`) — this app sets NO cookies at all (no
 * `document.cookie`/cookie-parser usage anywhere in `local-gifts/src`);
 * everything is `localStorage`/`sessionStorage`. Not session-gated, for
 * the same reason PrivacyPolicyScreen.jsx isn't (see that page's own
 * `page.js` comment) — a cookies policy has to be readable by a visitor
 * who isn't signed in yet, and this screen reads no customer-specific data.
 *
 * NL translation, direct user request (2026-09-22) — same `t(key,
 * fallback)` conversion as PrivacyPolicyScreen.jsx (see that component's
 * own comment for the full reasoning), real `legal.cookies.*` entries in
 * both `src/lib/i18n/en.js`/`nl.js`.
 */
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { Cookie } from 'lucide-react';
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
    titleKey: 'legal.cookies.s1.title', titleFallback: '1. We don’t use cookies',
    body: [
      { key: 'legal.cookies.s1.p1', fallback: 'LocalGifts does not set any cookies — not for tracking, not for advertising, and not for basic functionality either. Everything below uses your browser’s local storage instead, which works differently: it never gets sent to any server automatically, and it’s only readable by this site.' },
    ],
  },
  {
    titleKey: 'legal.cookies.s2.title', titleFallback: '2. No tracking or advertising',
    body: [
      { key: 'legal.cookies.s2.p1', fallback: 'We do not run any analytics or advertising tools — no Google Analytics, Meta Pixel, PostHog, or anything similar. Nothing here builds a profile of your behaviour or follows you to other sites.' },
    ],
  },
  {
    titleKey: 'legal.cookies.s3.title', titleFallback: '3. What we do store in your browser',
    body: [
      { key: 'legal.cookies.s3.p1', fallback: 'Sign-in session: keeps you signed in between visits.' },
      { key: 'legal.cookies.s3.p2', fallback: 'In-progress screens: things like an unfinished Gift, Discover search filters, or a business owner’s draft listing, kept temporarily so the app feels responsive. Most of this clears automatically when you close the tab.' },
      { key: 'legal.cookies.s3.p3', fallback: 'Guest favourites: if you save a favourite before creating an account, it’s kept on your device only, until you sign in.' },
    ],
  },
  {
    titleKey: 'legal.cookies.s4.title', titleFallback: '4. Your control',
    body: [
      { key: 'legal.cookies.s4.p1', fallback: 'Since none of this is a cookie, there’s no cookie banner to click through. You can clear any of it at any time via your browser’s own site data settings — doing so simply signs you out and clears any in-progress screens.' },
    ],
  },
  {
    titleKey: 'legal.cookies.s5.title', titleFallback: '5. Changes to this policy',
    body: [
      { key: 'legal.cookies.s5.p1', fallback: 'If that ever changes — for example, if we introduce analytics in the future — we’ll update this page and, if required, add a real consent mechanism rather than silently starting to track.' },
    ],
  },
];

export function CookiesPolicyScreen() {
  const router = useRouter();
  const { t } = useLocalization();

  return (
    // Direct user bug fix (2026-09-22) — same desktop-layout fix as
    // PrivacyPolicyScreen.jsx (see that component's own comment for the
    // full reasoning): was a fixed mobile-width column on every screen
    // size, now widens and grids at `lg:`.
    <div className="mx-auto w-full max-w-lg pb-8 lg:max-w-4xl lg:pb-16">
      <PageHeader onBack={() => router.back()}>
        <h1 className="text-center text-sm font-medium lg:text-base">{t('legal.cookies.page_title', 'Cookies policy')}</h1>
      </PageHeader>

      <motion.div
        variants={staggerContainer}
        initial="hidden"
        animate="visible"
        className="space-y-5 p-4 lg:grid lg:grid-cols-2 lg:gap-5 lg:space-y-0 lg:p-8"
      >
        <motion.div variants={fadeUp} className="flex items-start gap-2 rounded-2xl bg-accent px-3.5 py-2.5 text-xs text-muted-foreground lg:col-span-2 lg:text-sm">
          <Cookie className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          {t('legal.cookies.badge', 'The short version: we don’t use cookies, and we don’t track you.')}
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
