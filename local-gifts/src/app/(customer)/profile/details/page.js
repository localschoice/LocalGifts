'use client';

/**
 * TASK 31 — Account details (screen 033). Real content, replacing the
 * auto-generated stub.
 */
import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';
import { AccountDetailsScreen } from '@/components/profile/AccountDetailsScreen';

export default function Page() {
  return (
    <RequireCustomerSession title="your account details">
      <AccountDetailsScreen />
    </RequireCustomerSession>
  );
}
