'use client';

/**
 * TASK 27 — My Gift Detail (screens 019/021/023-025/050-052). Real content,
 * replacing the auto-generated stub.
 */
import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';
import { MyGiftDetailScreen } from '@/components/mygifts/MyGiftDetailScreen';

export default function Page() {
  return (
    <RequireCustomerSession title="this Gift">
      <MyGiftDetailScreen />
    </RequireCustomerSession>
  );
}
