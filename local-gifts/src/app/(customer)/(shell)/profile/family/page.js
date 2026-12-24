'use client';

/** LocalGifts for Kids phase 2, P16: My family overview (adult only). */
import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';
import { FamilyOverview } from '@/components/family/FamilyOverview';

export default function Page() {
  return (
    <RequireCustomerSession title="your profile">
      <FamilyOverview />
    </RequireCustomerSession>
  );
}
