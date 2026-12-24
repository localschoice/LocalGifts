'use client';

/** LocalGifts for Kids phase 2, P16: one child profile (adult only). */
import { use } from 'react';
import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';
import { ChildDetail } from '@/components/family/ChildDetail';

export default function Page({ params }) {
  const { childId } = use(params);
  return (
    <RequireCustomerSession title="your profile">
      <ChildDetail childId={childId} />
    </RequireCustomerSession>
  );
}
