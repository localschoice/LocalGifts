'use client';

/**
 * /auth/verified — NOT one of the spec's 55 numbered screens, but a REAL
 * route this backend requires regardless: `services/customer.auth.service.js:
 * sendVerificationEmail` builds the real signup confirmation email's link as
 * `${FRONTEND_URL}/auth/verified?token_hash=...&type=signup`.
 *
 * 2026-09-07, direct user fix — this page used to be a purely static "thanks"
 * screen, because verification itself used to happen entirely on Supabase's
 * own hosted `/auth/v1/verify` redirect endpoint before the browser ever got
 * here. That redirect depended on Supabase's Redirect URLs allow-list, which
 * kept silently falling back to the project's Site URL (a different app
 * entirely) instead of landing here — see `sendVerificationEmail`'s own doc
 * comment for the full story. This page now does the verification itself:
 * `supabase.auth.verifyOtp({ token_hash, type: 'signup' })`, a plain client-
 * side API call (standard public method, no special permission) that
 * confirms the email and returns a real session — no redirect, no Site URL,
 * no allow-list involved at all.
 */
import { useEffect, useState, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { supabase as customerSupabase } from '@/lib/supabase/client';
import { lgCustomerApi } from '@/services/customerApi';
import { checkBusinessAccount } from '@/lib/auth/businessAccountCheck';

// token_hash -> the one verification already started for it.
const verifications = new Map();

function verifyOnce(tokenHash) {
  if (!verifications.has(tokenHash)) {
    verifications.set(tokenHash, (async () => {
      const { error } = await customerSupabase.auth.verifyOtp({ token_hash: tokenHash, type: 'signup' });
      if (error) {
        // Already used or expired. Email scanners and a second click both
        // consume the link first while the account itself IS verified. If a
        // session already exists (this browser verified it a moment ago),
        // carry on; otherwise say so honestly instead of "malformed".
        const { data } = await customerSupabase.auth.getSession();
        if (!data?.session) return 'used';
      }
      // A BUSINESS account (registered through "Register your business") belongs in the business app - its own onboarding
      // wizard starts there. Only a customer account gets the customer onboarding below.
      const account = await checkBusinessAccount();
      if (account.status === 'business') return 'business';

      // Review #19 - a NEW customer account goes straight into onboarding (a real
      // session now exists). Starting it is idempotent: it only ever moves
      // "never started" -> pending, so an old link can't reopen it. If it
      // can't be started, fall back to the plain "verified" screen.
      try {
        const { data } = await lgCustomerApi.startOnboarding();
        if (data?.status === 'pending') return 'onboarding';
      } catch {
        /* fall through */
      }
      return 'success';
    })());
  }
  return verifications.get(tokenHash);
}

export default function EmailVerifiedPage() {
  return (
    <Suspense>
      <EmailVerifiedContent />
    </Suspense>
  );
}

function EmailVerifiedContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  // 'checking' | 'success' | 'used' | 'invalid'
  const [status, setStatus] = useState('checking');

  useEffect(() => {
    const tokenHash = searchParams.get('token_hash');
    const type = searchParams.get('type');

    if (!tokenHash || type !== 'signup') {
      // A genuine one-time branch, not a derived-render case — satisfies
      // react-hooks/set-state-in-effect the same way RevealScreen.jsx's own
      // auto-claim effect and reset-password's earlier hash-parse did.
      queueMicrotask(() => setStatus('invalid'));
      return;
    }

    // A verification token is single-use. This effect can run twice for the
    // same link (React Strict Mode in dev, a re-render that changes the
    // searchParams object): the 2nd call would get "already used" and used to
    // overwrite the real "verified" result with "This link isn't valid" even
    // though the account WAS verified. So each token is verified exactly
    // once, and every run of the effect just applies that same one result.
    verifyOnce(tokenHash).then((result) => {
      if (result === 'onboarding') router.replace('/onboarding');
      else if (result === 'business') router.replace('/business');
      else setStatus(result);
    });
  }, [searchParams, router]);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-4 text-center">
      <div className="w-full max-w-sm space-y-4">
        <Link href="/home" aria-label="LocalGifts, Home" className="mx-auto block w-fit">
          <Image src="/brand/localgifts-logo.svg" alt="LocalGifts" width={216} height={66} priority className="block mix-blend-multiply" />
        </Link>

        {status === 'checking' ? (
          <p className="text-sm text-muted-foreground">Verifying your email…</p>
        ) : status === 'success' ? (
          <>
            <p className="text-sm font-medium">Your email is verified</p>
            <p className="text-sm text-muted-foreground">You can now sign in to your account.</p>
            <Button render={<Link href="/sign-in" />} nativeButton={false} className="w-full">
              Sign in
            </Button>
          </>
        ) : status === 'used' ? (
          <>
            <p className="text-sm font-medium">This link was already used or has expired</p>
            <p className="text-sm text-muted-foreground">If you already verified your email, you can just sign in. Otherwise, sign in to get a new verification email.</p>
            <Button render={<Link href="/sign-in" />} nativeButton={false} className="w-full">
              Go to sign in
            </Button>
          </>
        ) : (
          <>
            <p className="text-sm font-medium">This link isn&apos;t valid</p>
            <p className="text-sm text-muted-foreground">It may be malformed, expired, or already used.</p>
            <Button render={<Link href="/sign-in" />} nativeButton={false} className="w-full">
              Back to sign in
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
