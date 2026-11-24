'use client';

/**
 * UXUI pack §13 ("My Gifts") — Bought tab: Gifts purchased for yourself
 * (`listBoughtGifts`, lg.customer.service.js) — new route, splitting what
 * used to be merged into the old Active tab alongside Received.
 */
import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';
import { MyGiftsTabs } from '@/components/customer/MyGiftsTabs';
import { MyGiftsListScreen } from '@/components/mygifts/MyGiftsListScreen';

export default function Page() {
  return (
    <RequireCustomerSession title="your Gifts">
      <MyGiftsTabs active="bought" />
      <MyGiftsListScreen tab="bought" />
    </RequireCustomerSession>
  );
}
