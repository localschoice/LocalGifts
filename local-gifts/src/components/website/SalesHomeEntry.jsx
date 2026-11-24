'use client';

/**
 * "/" in PRE_LAUNCH: the Business Sales Page, rendered at once for a guest. A visitor who is already signed in is sent where the LIVE
 * entry would send them, so a business mid-onboarding or a customer with a Gift is never parked on a sales page.
 */
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { checkBusinessAccount } from '@/lib/auth/businessAccountCheck';
import { BusinessLandingPage } from '@/components/business/landing/BusinessLandingPage';

export function SalesHomeEntry() {
  const router = useRouter();
  const { session, loading } = useCustomerAuth();

  useEffect(() => {
    if (loading || !session) return;
    checkBusinessAccount().then((result) => {
      router.replace(result.status === 'business' ? '/business' : '/discover');
    });
  }, [loading, session, router]);

  return <BusinessLandingPage />;
}
