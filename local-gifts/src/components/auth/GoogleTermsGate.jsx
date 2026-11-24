'use client';

/**
 * A Google account must accept the Terms before it uses the app. The "Almost there" screen asks for it right after
 * Google sign-in, but a person can close the tab on that screen - so this sends any signed-in Google account that
 * has not accepted yet back there, on every customer page except the ones needed to read the Terms or sign out.
 * Email sign-ups already give consent in the form, so they are never asked.
 */
import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { lgCustomerApi } from '@/services/customerApi';

const ALLOWED = ['/auth/almost-there', '/auth/callback', '/profile/terms', '/profile/privacy-policy', '/profile/cookies', '/support'];

export const GOOGLE_TERMS_QUERY_KEY = ['google-terms-status'];

export function GoogleTermsGate() {
  const { session } = useCustomerAuth();
  const pathname = usePathname();
  const router = useRouter();
  const signedInWithGoogle = !!session && (session.user?.app_metadata?.providers ?? []).includes('google');

  const { data } = useQuery({
    queryKey: GOOGLE_TERMS_QUERY_KEY,
    queryFn: () => lgCustomerApi.googleTermsStatus().then((res) => res.data),
    enabled: signedInWithGoogle,
    staleTime: 60_000,
  });

  const mustAccept = !!data?.needs_terms && !ALLOWED.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  useEffect(() => {
    if (mustAccept) router.replace('/auth/almost-there');
  }, [mustAccept, router]);

  return null;
}
