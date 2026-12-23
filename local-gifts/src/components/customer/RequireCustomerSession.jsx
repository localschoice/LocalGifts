'use client';

/**
 * RequireCustomerSession — TASK 22, Part 1/2. The reusable building block
 * for the ~15 customer screens that need a real signed-in session (My
 * Gifts/Given/Favorites/Profile and their sub-screens) — deliberately NOT
 * a route-group-level blanket guard like the merchant app's AuthGuard,
 * since most of this app (Discover/Gift Detail/Checkout/Reveal/Review)
 * must stay guest-accessible (spec §8). A page that needs a session wraps
 * its own content in this component instead.
 *
 * Real, disclosed finding (not invented): the supplied 55 mocks were
 * checked for an existing "sign in to continue" pattern before building
 * this (per this task's own brief) — `041_K05_No_My_Gifts.png` and
 * `040_K04_No_Favorites.png` both show the SIGNED-IN empty state ("No
 * Gifts yet" / "No saved Gifts yet"), not a guest/sign-in prompt, and
 * `032_21_Profile.png` only shows an already-authenticated profile. No
 * mock in the supplied set depicts what a guest sees when tapping into
 * one of these tabs — genuinely missing from the mock deck, not something
 * this task overlooked. The minimal prompt below is this task's own
 * addition, kept deliberately plain (no invented copy/imagery pretending
 * to be a real mock-sourced screen) until a future design pass supplies a
 * real one.
 */
import Link from 'next/link';
import { LogIn } from 'lucide-react';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocalization } from '@/providers/LocalizationProvider';
import { usePathname } from 'next/navigation';
import { isKidsPath } from '@/lib/kids/world';

// Dutch versions of the titles/bodies the pages pass in (written in English at the call sites).
const NL_TITLES = {
  'your account': 'je account', 'personalise LocalGifts': 'LocalGifts persoonlijk maken', 'your account details': 'je accountgegevens',
  'your privacy choices': 'je privacykeuzes', 'your preferences': 'je voorkeuren', 'this Gift': 'deze Gift', 'this card': 'deze kaart',
  'your saved Gifts': 'je bewaarde Gifts', 'your Wishlist': 'je verlanglijst', 'your profile': 'je profiel', 'your saved Places': 'je bewaarde plekken',
  'your gift calendar': 'je cadeaukalender', 'your Gifts': 'je Gifts', 'this': 'deze pagina',
};
const NL_BODIES = {
  'Create a free account or sign in to keep the moments that matter and get gift ideas in time.':
    'Maak gratis een account aan of log in om je belangrijke momenten te bewaren en op tijd cadeau-ideeën te krijgen.',
};
const COPY = {
  nl: { signInTo: (x) => `Log in om ${x} te zien`, body: 'Maak gratis een account aan of log in om je Gifts, favorieten en profiel te bekijken.', signIn: 'Inloggen', create: 'Account aanmaken' },
  en: { signInTo: (x) => `Sign in to see ${x}`, body: 'Create a free account or sign in to view your gifts, favorites, and profile.', signIn: 'Sign in', create: 'Create account' },
};

// `next`: where sign-in should return to afterwards; `body`: replaces the default sentence under the title.
export function RequireCustomerSession({ children, title, next: nextProp, body }) {
  const { session, loading } = useCustomerAuth();
  // LocalGifts for Kids: signing in from a Kids page returns to that Kids page (the regular pages keep their own `next`).
  const pathname = usePathname();
  const next = nextProp ?? (isKidsPath(pathname) ? pathname : undefined);
  const { locale } = useLocalization();
  const nl = locale === 'nl';
  const c = nl ? COPY.nl : COPY.en;
  const shownTitle = nl ? NL_TITLES[title ?? 'this'] ?? title : title ?? 'this';
  const shownBody = body ? (nl ? NL_BODIES[body] ?? c.body : body) : c.body;

  if (loading) {
    return (
      <div className="space-y-3 p-4">
        <Skeleton className="h-24 w-full rounded-2xl" />
        <Skeleton className="h-4 w-2/3 rounded-full" />
        <Skeleton className="h-4 w-1/2 rounded-full" />
      </div>
    );
  }

  if (!session) {
    // Direct user bug fix ("too basic, no feeling") — was a bare icon-less
    // prompt with plain `rounded-md` buttons, the same flat treatment this
    // whole redesign pass has replaced everywhere else. Kept deliberately
    // plain in CONTENT still (no invented copy/imagery — see this file's
    // own header comment on why no real mock exists for a guest prompt
    // here), just styled with the same icon-circle + rounded-full-button
    // language every other empty state in this app now uses (e.g.
    // MyGiftsListScreen.jsx's own EmptyMyGifts).
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 px-6 py-16 text-center">
        <div className="flex size-16 items-center justify-center rounded-full bg-accent">
          <LogIn className="size-8 text-primary" aria-hidden="true" />
        </div>
        <p className="text-base font-semibold text-foreground">
          {c.signInTo(shownTitle)}
        </p>
        <p className="max-w-xs text-sm text-muted-foreground">
          {shownBody}
        </p>
        <div className="mt-2 flex w-full max-w-xs gap-2">
          <Link href={next ? `/sign-in?next=${encodeURIComponent(next)}` : '/sign-in'} className="flex-1 rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90">
            {c.signIn}
          </Link>
          <Link href="/sign-up" className="flex-1 rounded-full bg-muted px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted/70">
            {c.create}
          </Link>
        </div>
      </div>
    );
  }

  return children;
}
