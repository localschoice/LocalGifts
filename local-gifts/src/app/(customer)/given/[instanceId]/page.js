'use client';

/**
 * TASK 28 — Given Gift Detail (screens 014/015/049, inline 046). Real
 * content, replacing the auto-generated stub.
 */
import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';
import { GivenDetailScreen } from '@/components/given/GivenDetailScreen';

export default function Page() {
  return (
    <RequireCustomerSession title="this Gift">
      <GivenDetailScreen />
    </RequireCustomerSession>
  );
}
