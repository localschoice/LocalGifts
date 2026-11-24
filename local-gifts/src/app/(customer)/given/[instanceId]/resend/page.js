'use client';

/**
 * TASK 28 — Resend confirmation (screen 054). Real content, replacing the
 * auto-generated stub.
 */
import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';
import { ResendSheet } from '@/components/given/ResendSheet';

export default function Page() {
  return (
    <RequireCustomerSession title="this Gift">
      <ResendSheet />
    </RequireCustomerSession>
  );
}
