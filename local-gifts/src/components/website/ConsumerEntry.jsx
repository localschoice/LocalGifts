'use client';

/**
 * "/" once the website phase is LIVE: the existing customer app entry.
 *
 * A logged-out visitor lands on /home (the real, guest-accessible landing page); a signed-in customer on /discover. A signed-in
 * business account goes back to /business, resolved with `checkBusinessAccount()` (TASK 24's shared helper, GET /api/business/me).
 * That is a client decision because the session lives in the SDK's localStorage, not a cookie a server component could read.
 */
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { checkBusinessAccount } from '@/lib/auth/businessAccountCheck';
import { IntroSplash } from '@/components/shared/IntroSplash';

// The intro image is a brand moment, shown once per browser session for about a second (never on later visits).
const INTRO_SEEN_KEY = 'lg-intro-seen';
const INTRO_MS = 1300;
const introAlreadySeen = () => {
  try { return sessionStorage.getItem(INTRO_SEEN_KEY) === '1'; } catch { return true; }
};

export function ConsumerEntry() {
  const router = useRouter();
  const { session, loading } = useCustomerAuth();
  const [introDone, setIntroDone] = useState(introAlreadySeen);

  useEffect(() => {
    if (introDone) return undefined;
    const id = setTimeout(() => {
      try { sessionStorage.setItem(INTRO_SEEN_KEY, '1'); } catch { /* ignore */ }
      setIntroDone(true);
    }, INTRO_MS);
    return () => clearTimeout(id);
  }, [introDone]);

  useEffect(() => {
    if (loading || !introDone) return; // wait for the initial session check to resolve — never guess before we actually know

    if (!session) {
      router.replace('/home');
      return;
    }

    // A real session exists — could be a plain customer OR a business account (TASK 24: one shared identity). 'not-business' and
    // 'unknown' (the check itself failed) both proceed into the customer app: a customer must never be stuck on this landing page
    // over a secondary check timing out.
    checkBusinessAccount().then((result) => {
      router.replace(result.status === 'business' ? '/business' : '/discover');
    });
  }, [loading, introDone, session, router]);

  return <IntroSplash />;
}
