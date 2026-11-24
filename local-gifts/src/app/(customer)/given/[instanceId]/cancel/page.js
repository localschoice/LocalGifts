'use client';

/**
 * TASK 28 — Cancel confirmation (screen 053). Real content, replacing the
 * auto-generated stub.
 */
import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';
import { CancelScheduleSheet } from '@/components/given/CancelScheduleSheet';

export default function Page() {
  return (
    <RequireCustomerSession title="this Gift">
      <CancelScheduleSheet />
    </RequireCustomerSession>
  );
}
