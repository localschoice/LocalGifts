'use client';

/**
 * UXUI pack §13 ("My Gifts") — Given tab, Scheduled sub-filter. Moved here
 * from the old standalone `/given/scheduled` route — see
 * `/my-gifts/given/page.js`'s own comment for the route-move reasoning.
 */
import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';
import { MyGiftsTabs } from '@/components/customer/MyGiftsTabs';
import { GivenListScreen } from '@/components/given/GivenListScreen';

export default function Page() {
  return (
    <RequireCustomerSession title="your Gifts">
      <MyGiftsTabs active="given" />
      <GivenListScreen tab="scheduled" />
    </RequireCustomerSession>
  );
}
