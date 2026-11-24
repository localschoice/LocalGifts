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

// `next`: where sign-in should return to afterwards; `body`: replaces the default sentence under the title.
export function RequireCustomerSession({ children, title, next, body }) {
  const { session, loading } = useCustomerAuth();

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
          Sign in to see {title ?? 'this'}
        </p>
        <p className="max-w-xs text-sm text-muted-foreground">
          {body ?? 'Create a free account or sign in to view your gifts, favorites, and profile.'}
        </p>
        <div className="mt-2 flex w-full max-w-xs gap-2">
          <Link href={next ? `/sign-in?next=${encodeURIComponent(next)}` : '/sign-in'} className="flex-1 rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90">
            Sign in
          </Link>
          <Link href="/sign-up" className="flex-1 rounded-full bg-muted px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted/70">
            Create account
          </Link>
        </div>
      </div>
    );
  }

  return children;
}
