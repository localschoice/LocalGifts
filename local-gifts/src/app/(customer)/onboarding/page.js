'use client';

/**
 * Review #19 - consumer onboarding. Full-screen (outside the tab shell). A
 * customer who is still "pending" is sent here by OnboardingGate until they
 * finish or skip; anyone else is bounced to Home by the screen itself.
 */
import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';
import { OnboardingScreen } from '@/components/onboarding/OnboardingScreen';

export default function Page() {
  return (
    <RequireCustomerSession title="personalise LocalGifts">
      <OnboardingScreen />
    </RequireCustomerSession>
  );
}
