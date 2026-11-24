'use client';

/**
 * UXUI pack §13 ("My Gifts") — Received tab, the default (page 11 of the
 * pack: "Default = GIFTS"-equivalent default-tab posture every other
 * multi-tab screen in this app already uses, e.g. Discover defaulting to
 * GIFTS). Previously this was the merged Active tab (TASK 27) — now a real,
 * separate "gifts someone sent me" list (`listReceivedGifts`,
 * lg.customer.service.js).
 */
import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';
import { MyGiftsTabs } from '@/components/customer/MyGiftsTabs';
import { MyGiftsListScreen } from '@/components/mygifts/MyGiftsListScreen';

export default function Page() {
  return (
    <RequireCustomerSession title="your Gifts">
      <MyGiftsTabs active="received" />
      <MyGiftsListScreen tab="received" />
    </RequireCustomerSession>
  );
}
