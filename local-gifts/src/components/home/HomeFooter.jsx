'use client';

/**
 * HomeFooter — direct client mock (2026-09-17), the footer that sits
 * directly after the Home page's business block (its own last content
 * section — see HomeScreen.jsx). Lives in `home/`, not `customer/`,
 * because it's scoped to the Home page only, not the whole shell — every
 * other shell screen (Discover, My Gifts, Profile, …) keeps its existing
 * layout with no footer, per the brief's own wording ("the footer comes
 * directly after it [the business block]").
 *
 * Link destinations, checked against what's real before wiring anything:
 *   - "Join LocalGifts" → `/business`, the real public business marketing
 *     landing page (previously linked straight to `/sign-up?type=business`,
 *     bypassing that page entirely — a real, reported gap once the landing
 *     page existed but nothing routed a guest to it; fixed alongside
 *     HomeScreen.jsx's matching "For businesses" CTA, same reasoning).
 *   - "Business login" → `/sign-in`, the one real unified sign-in for both
 *     customer and business accounts (see that page's own header comment).
 *   - "Help & FAQ" → `/support`, the real Help & Support screen. "Contact",
 *     About, How it works and Suggest a local favourite → the public website
 *     pages (W04), the way into them once "/" is the consumer platform.
 *   - "Privacy" / "Cookies" → direct user request (2026-09-22): now real,
 *     guest-accessible, COMPLETE pages (`/profile/privacy-policy`,
 *     `/profile/cookies` — PrivacyPolicyScreen.jsx/CookiesPolicyScreen.jsx),
 *     closing the `docs/KNOWN_ISSUES.md` #30 gap these used to be plain,
 *     non-interactive text for. Privacy Policy's own former §8 "Contact"
 *     (the one real disclosed gap it had — no live contact channel exists)
 *     was removed rather than shown, same direct follow-up round — this
 *     page is meant to read as finished, not as a punch list.
 *   - "Terms" → deliberately NOT linked here (direct user follow-up,
 *     same day) — real, unresolved gaps (governing law, liability,
 *     dispute resolution, the operating entity's own legal identity) that
 *     only the business/its legal counsel can answer, not this app's code.
 *     The page itself still exists at `/profile/terms` (TermsScreen.jsx),
 *     just not surfaced from here until those answers are real.
 *   - Language — real bug fix, direct user report (2026-09-22): "i am not
 *     table to change lang using the EN and NL toggle." Confirmed live — a
 *     signed-in customer clicking this had genuinely ZERO visible effect,
 *     not a misperception: `LocalizationProvider`'s `locale` always prefers
 *     the customer's SAVED PROFILE locale over `setLocale()`'s local/guest
 *     state (by design, for Settings' own picker — see that provider's own
 *     header comment), and this footer used to call ONLY `setLocale()`,
 *     never touching the real profile. A guest (no profile) was never
 *     affected — confirmed working before this fix too. Now mirrors
 *     SettingsScreen.jsx's own language picker exactly: `setLocale()`
 *     always (the guest/optimistic path), PLUS `useUpdateProfileMutation()`
 *     when a real session exists, so a signed-in customer's click actually
 *     persists to their account instead of being silently overridden on
 *     the very next render.
 *
 * The red ribbon mark reuses `/ribbon.png` (already on the search bar)
 * instead of `/logo-v2.png` — that logo's wordmark is baked in as solid
 * black pixels, illegible on this footer's dark background, and no
 * dark-mode logo variant exists in `public/` to swap in instead.
 */
import Link from 'next/link';
import Image from 'next/image';
import { CONSUMER_LOGO } from '@/lib/brandAssets';
import { HOW_IT_WORKS_HREF } from '@/lib/brandPages';
import { Loader2 } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { useUpdateProfileMutation } from '@/hooks/useCustomerProfile';

function FooterColumn({ title, children }) {
  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-wide text-navy-foreground/50">{title}</p>
      <div className="mt-3 flex flex-col gap-2 text-sm">{children}</div>
    </div>
  );
}

export function HomeFooter() {
  const { t, locale, setLocale } = useLocalization();
  const { session } = useCustomerAuth();
  const updateProfile = useUpdateProfileMutation();

  function handleSetLocale(nextLocale) {
    setLocale(nextLocale);
    // Real bug fix, direct user report — a signed-in customer's saved
    // profile locale always wins over the local/guest state `setLocale()`
    // alone sets (LocalizationProvider's own documented precedence), so
    // without this the click above would get silently overridden on the
    // very next render. Mirrors SettingsScreen.jsx's own language picker.
    if (session) updateProfile.mutate({ locale: nextLocale });
  }

  // Direct user follow-up — while the real profile update is in flight for
  // a signed-in customer, show a spinner on the SPECIFIC option they just
  // clicked (not a generic page-wide loading state) so it's clear the tap
  // registered and something is actually happening, not just silently
  // waiting on a round trip. `updateProfile.variables` (the object last
  // passed to `.mutate()`) is what ties the in-flight request back to
  // which of the two buttons triggered it. A guest never sees this — their
  // `setLocale()` above is synchronous, there's nothing to wait on.
  const pendingLocale = session && updateProfile.isPending ? updateProfile.variables?.locale : null;

  return (
    <footer className="mt-2 rounded-3xl bg-navy px-6 py-8 text-navy-foreground sm:px-10 sm:py-10">
      <div className="flex items-center">
        {/* Review #32/#47 - the official transparent dark logo (red symbol, white letters) directly on the navy footer: no
            white chip, border or backdrop. */}
        <Image src={CONSUMER_LOGO.dark} alt="LocalGifts" width={1421} height={326} className="h-auto w-[110px]" />
      </div>

      <div className="mt-8 grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-4">
        <FooterColumn title={t('footer.for_businesses', 'For businesses')}>
          <Link href="/business" className="text-navy-foreground/80 hover:text-navy-foreground">
            {t('footer.join', 'Join LocalGifts')}
          </Link>
          <Link href="/sign-in" className="text-navy-foreground/80 hover:text-navy-foreground">
            {t('footer.business_login', 'Business login')}
          </Link>
        </FooterColumn>

        <FooterColumn title={t('footer.support', 'Support')}>
          <Link href="/support" className="text-navy-foreground/80 hover:text-navy-foreground">
            {t('footer.help_faq', 'Help & FAQ')}
          </Link>
          <Link href="/contact" className="text-navy-foreground/80 hover:text-navy-foreground">
            {t('footer.contact', 'Contact')}
          </Link>
          <Link href="/about" className="text-navy-foreground/80 hover:text-navy-foreground">
            {t('website.navigation.002')}
          </Link>
          <Link href={HOW_IT_WORKS_HREF} className="text-navy-foreground/80 hover:text-navy-foreground">
            {t('website.navigation.003')}
          </Link>
          <Link href="/suggest-a-local-favourite" className="text-navy-foreground/80 hover:text-navy-foreground">
            {t('website.navigation.008')}
          </Link>
        </FooterColumn>

        <FooterColumn title={t('footer.legal', 'Legal')}>
          {/* Direct user request (2026-09-22) — Privacy/Cookies are real,
              complete pages, replacing the plain non-interactive text
              these used to be. "Terms" (`/profile/terms`, TermsScreen.jsx)
              deliberately has NO link here — direct user follow-up request,
              same day: that page still has real, disclosed gaps (governing
              law, liability, dispute resolution, the legal entity's own
              identity — none of these are facts this app's own code can
              answer). The page itself is NOT deleted, still reachable
              directly at `/profile/terms` once those real answers exist —
              just not linked from here until it's actually complete. */}
          <Link href="/profile/privacy-policy" className="text-navy-foreground/80 hover:text-navy-foreground">
            {t('footer.privacy', 'Privacy')}
          </Link>
          <Link href="/profile/cookies" className="text-navy-foreground/80 hover:text-navy-foreground">
            {t('footer.cookies', 'Cookies')}
          </Link>
        </FooterColumn>

        <FooterColumn title={t('footer.language', 'Language')}>
          <div className="flex items-center gap-2 text-navy-foreground/80">
            <button
              type="button"
              onClick={() => handleSetLocale('en')}
              disabled={pendingLocale != null}
              className={`inline-flex items-center gap-1.5 disabled:opacity-70 ${locale === 'en' ? 'font-semibold text-navy-foreground' : 'hover:text-navy-foreground'}`}
            >
              {pendingLocale === 'en' && <Loader2 className="size-3 animate-spin" aria-hidden="true" />}
              English
            </button>
            <span className="text-navy-foreground/40">|</span>
            <button
              type="button"
              onClick={() => handleSetLocale('nl')}
              disabled={pendingLocale != null}
              className={`inline-flex items-center gap-1.5 disabled:opacity-70 ${locale === 'nl' ? 'font-semibold text-navy-foreground' : 'hover:text-navy-foreground'}`}
            >
              {pendingLocale === 'nl' && <Loader2 className="size-3 animate-spin" aria-hidden="true" />}
              Nederlands
            </button>
          </div>
        </FooterColumn>
      </div>

      <div className="mt-10 border-t border-navy-foreground/10 pt-6 text-xs text-navy-foreground/50">
        {/* Year is computed live, not baked into the CMS/dictionary string
            — a frozen "© 2026" would go stale every January otherwise. */}
        © {new Date().getFullYear()} {t('footer.brand', 'LocalGifts')}. {t('footer.rights', 'All rights reserved.')}
      </div>
    </footer>
  );
}
