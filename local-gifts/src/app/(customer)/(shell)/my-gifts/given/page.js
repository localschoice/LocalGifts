'use client';

/**
 * UXUI pack §13 ("My Gifts") — Given tab: Gifts sent or planned for another
 * recipient. Moved here from the old standalone `/given` route (folded
 * under the pack's unified My Gifts root) — GivenListScreen itself is
 * reused as-is (its own doc comment explains the route move and the
 * backend's now-active-only scoping).
 */
import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';
import { MyGiftsTabs } from '@/components/customer/MyGiftsTabs';
import { GivenListScreen } from '@/components/given/GivenListScreen';

export default function Page() {
  return (
    <RequireCustomerSession title="your Gifts">
      <MyGiftsTabs active="given" />
      <GivenListScreen tab="all" />
    </RequireCustomerSession>
  );
}
