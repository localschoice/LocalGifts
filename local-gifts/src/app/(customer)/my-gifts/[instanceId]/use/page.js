'use client';

/**
 * TASK 27 — Use Gift (screens 020/022). Real content, replacing the
 * auto-generated stub.
 */
import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';
import { UseGiftScreen } from '@/components/mygifts/UseGiftScreen';

export default function Page() {
  return (
    <RequireCustomerSession title="this Gift">
      <UseGiftScreen />
    </RequireCustomerSession>
  );
}
