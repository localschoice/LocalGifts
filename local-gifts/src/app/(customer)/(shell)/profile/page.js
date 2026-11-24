'use client';

/**
 * TASK 31 — Profile home (screen 032). Real content, replacing the
 * auto-generated stub.
 */
import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';
import { ProfileScreen } from '@/components/profile/ProfileScreen';

export default function Page() {
  return (
    <RequireCustomerSession title="your profile">
      <ProfileScreen />
    </RequireCustomerSession>
  );
}
