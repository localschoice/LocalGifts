'use client';

import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';
import { MyCardDetailScreen } from '@/components/mygifts/MyCardDetailScreen';

export default function Page() {
  return (
    <RequireCustomerSession title="this card">
      <MyCardDetailScreen />
    </RequireCustomerSession>
  );
}
