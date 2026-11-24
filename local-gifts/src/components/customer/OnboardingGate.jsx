'use client';

/**
 * Review #19 - keeps a customer in onboarding until they finish or skip.
 *
 * Wraps the customer tab shell. A signed-in customer whose onboarding status
 * (read from the database) is 'pending' is sent to /onboarding, which resumes
 * at the step they left. Customers who never started onboarding (everyone who
 * already had an account), completed it, or skipped it are never gated, and
 * routes outside the shell (checkout, receiving a Gift, ...) are never gated
 * either, so onboarding never interrupts a purchase or an opened Gift.
 */
import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useOnboardingQuery } from '@/hooks/useOnboarding';

export function OnboardingGate({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const { data } = useOnboardingQuery();
  const pending = data?.status === 'pending';

  useEffect(() => {
    if (pending) router.replace(pathname === '/calendar' ? '/onboarding?next=/calendar' : '/onboarding');
  }, [pending, pathname, router]);

  if (pending) return null;
  return children;
}
