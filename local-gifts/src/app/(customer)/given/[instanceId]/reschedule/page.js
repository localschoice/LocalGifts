'use client';

/**
 * TASK 28 — Reschedule confirmation (screen 055). Real content, replacing
 * the auto-generated stub.
 */
import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';
import { RescheduleSheet } from '@/components/given/RescheduleSheet';

export default function Page() {
  return (
    <RequireCustomerSession title="this Gift">
      <RescheduleSheet />
    </RequireCustomerSession>
  );
}
