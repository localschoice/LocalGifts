'use client';

/**
 * /business: the public Sales Page for a visitor, and straight into the app for a signed-in business (AuthGuard in the (protected)
 * layout takes over from there, including its pre-LIVE onboarding routing). Telling those apart needs the client-side Supabase
 * session, see AuthGuard.jsx's header comment.
 *
 * The Sales Page is shared with "/", so it uses the customer localization everywhere; both providers read the same saved language.
 */
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth/AuthProvider';
import { CustomerAuthProvider } from '@/lib/auth/CustomerAuthProvider';
import { LocalizationProvider } from '@/providers/LocalizationProvider';
import { BusinessLandingPage } from '@/components/business/landing/BusinessLandingPage';

export function BusinessRootEntry() {
  const { session, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && session) router.replace('/business/home'); // Task 2: Home is the business start screen
  }, [loading, session, router]);

  // Avoid flashing the marketing page for an instant before an already-authenticated visitor's redirect above kicks in.
  if (loading || session) return null;

  return (
    <CustomerAuthProvider>
      <LocalizationProvider>
        <BusinessLandingPage />
      </LocalizationProvider>
    </CustomerAuthProvider>
  );
}
