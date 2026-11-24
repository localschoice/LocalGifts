'use client';

/**
 * Terms of use — direct user request (2026-09-22): the last of the Home
 * footer's three "coming soon" legal links (see CookiesPolicyScreen.jsx's
 * own header comment for the other two, built in the same round).
 *
 * Different risk profile from Privacy/Cookies, disclosed here rather than
 * glossed over: a Privacy or Cookies policy is a factual description of
 * what the app actually does (verifiable directly against the code), but a
 * real Terms of Use also needs jurisdiction-specific legal choices —
 * governing law, liability limitations, dispute resolution — that
 * aren't facts to look up in this codebase, they're decisions only the
 * business/its legal counsel can make. Same principle this project has
 * followed throughout (`docs/KNOWN_ISSUES.md` #30, the missing-legal-entity
 * gap in PrivacyPolicyScreen.jsx): every OPERATIONAL claim below (what
 * LocalGifts is, how buying/redeeming/refunds/account deletion actually
 * work) is verified against the real code — same sources as the Privacy
 * Policy (`lg.checkout.service.js`, `lg.redemption`/`lg.scan.service.js`,
 * `account-deletion.service.js`, `BACKEND/lib/mollie.js`). The genuinely
 * legal sections (§7) are explicitly marked as pending real legal review,
 * not filled with invented boilerplate clauses.
 *
 * Not session-gated — same reasoning as the other two legal pages.
 *
 * Direct user follow-up (2026-09-22): §7 originally also had a standalone
 * banner below it reading "please have this reviewed by your legal
 * counsel" — a real bug, not just redundant. That line is addressed to
 * whoever OPERATES LocalGifts, not to the customer reading a live Terms of
 * Use page; showing internal review guidance to an end user on a
 * customer-facing legal page is the wrong audience for that text entirely.
 * Removed — §7's own body copy already discloses the same gap correctly,
 * in language addressed TO the customer ("we're disclosing that plainly
 * rather than..."). The instruction to get real legal review before
 * treating this as binding belongs here, in a comment for whoever
 * maintains this page next, not on the rendered page itself.
 *
 * NL translation, direct user request (2026-09-22) — same `t(key,
 * fallback)` conversion as the other two legal pages, real `legal.terms.*`
 * entries in both `src/lib/i18n/en.js`/`nl.js`. §7's own body text (the
 * disclosed pending-legal-review gap) is translated too, in the same
 * customer-facing tone as the English original — translating it doesn't
 * make the underlying gap any less real, it's still the same honest
 * disclosure, just in Dutch.
 */
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { FileText } from 'lucide-react';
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
    titleKey: 'legal.terms.s1.title', titleFallback: '1. What LocalGifts is',
    body: [
      { key: 'legal.terms.s1.p1', fallback: 'LocalGifts is a marketplace that lets you discover, buy, send and redeem gift vouchers and gift credit from independent local businesses. By creating an account or making a purchase, you agree to these terms.' },
    ],
  },
  {
    titleKey: 'legal.terms.s2.title', titleFallback: '2. Your account',
    body: [
      { key: 'legal.terms.s2.p1', fallback: 'You need accurate information to create an account, and you’re responsible for keeping your sign-in details secure. You can update your name and language at any time from Account details, and request account deletion from Settings → Privacy choices.' },
    ],
  },
  {
    titleKey: 'legal.terms.s3.title', titleFallback: '3. Buying and paying for a Gift',
    body: [
      { key: 'legal.terms.s3.p1', fallback: 'Prices are shown to you before you pay. Payment is processed securely by Mollie (iDEAL, card and similar methods) — we never see or store your full card or bank details. A Gift is only created once payment succeeds.' },
    ],
  },
  {
    titleKey: 'legal.terms.s4.title', titleFallback: '4. Using a Gift',
    body: [
      { key: 'legal.terms.s4.p1', fallback: 'A Gift is either a fixed Offer (redeemed in one visit) or Value credit (a balance you can use across multiple visits). To redeem, you show the QR code or secret code to staff at the participating business — only staff can complete a redemption.' },
      { key: 'legal.terms.s4.p2', fallback: 'We don’t guarantee that any specific business or Gift stays available — participating businesses manage their own listings and can change what they offer.' },
    ],
  },
  {
    titleKey: 'legal.terms.s5.title', titleFallback: '5. Refunds and cancellations',
    body: [
      { key: 'legal.terms.s5.p1', fallback: 'Refunds for a Gift are handled by the business that issued it, according to their own policy. If you paid for a Gift you never received, contact us and we’ll help track it down.' },
    ],
  },
  {
    titleKey: 'legal.terms.s6.title', titleFallback: '6. Acceptable use',
    body: [
      { key: 'legal.terms.s6.p1', fallback: 'Don’t attempt to defraud a business or LocalGifts, redeem a Gift you don’t genuinely hold, or otherwise misuse the platform. We may suspend an account involved in that kind of activity.' },
    ],
  },
  {
    titleKey: 'legal.terms.s7.title', titleFallback: '7. Legal terms pending review',
    body: [
      { key: 'legal.terms.s7.p1', fallback: 'The formal legal sections a Terms of Use normally also covers — governing law and jurisdiction, limitation of liability, and dispute resolution — depend on real legal decisions specific to the operating business, not on how the app behaves. We’re disclosing that plainly rather than filling this section with generic legal text that may not actually be correct for LocalGifts.' },
    ],
  },
  {
    titleKey: 'legal.terms.s8.title', titleFallback: '8. Changes to these terms',
    body: [
      { key: 'legal.terms.s8.p1', fallback: 'If these terms change meaningfully, we’ll update this page.' },
    ],
  },
];

export function TermsScreen() {
  const router = useRouter();
  const { t } = useLocalization();

  return (
    // Direct user bug fix (2026-09-22) — same desktop-layout fix as
    // PrivacyPolicyScreen.jsx/CookiesPolicyScreen.jsx (see that component's
    // own comment for the full reasoning): was a fixed mobile-width column
    // on every screen size, now widens and grids at `lg:`.
    <div className="mx-auto w-full max-w-lg pb-8 lg:max-w-4xl lg:pb-16">
      <PageHeader onBack={() => router.back()}>
        <h1 className="text-center text-sm font-medium lg:text-base">{t('legal.terms.page_title', 'Terms of use')}</h1>
      </PageHeader>

      <motion.div
        variants={staggerContainer}
        initial="hidden"
        animate="visible"
        className="space-y-5 p-4 lg:grid lg:grid-cols-2 lg:gap-5 lg:space-y-0 lg:p-8"
      >
        <motion.div variants={fadeUp} className="flex items-start gap-2 rounded-2xl bg-accent px-3.5 py-2.5 text-xs text-muted-foreground lg:col-span-2 lg:text-sm">
          <FileText className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          {t('legal.terms.badge', 'The plain-language version of how buying, using and refunding a Gift actually works on LocalGifts.')}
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
