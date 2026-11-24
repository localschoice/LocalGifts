'use client';

/**
 * UXUI pack §15 ("Profile") — Preferences, direct user request.
 */
import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';
import { PreferencesScreen } from '@/components/profile/PreferencesScreen';

export default function Page() {
  return (
    <RequireCustomerSession title="your preferences">
      <PreferencesScreen />
    </RequireCustomerSession>
  );
}
