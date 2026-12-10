'use client';

// Haarlem pilot Q04: Contactvoorkeuren, the customer's email permissions per business.
import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';
import { ContactPreferencesScreen } from '@/components/consent/ContactPreferencesScreen';

export default function Page() {
  return (
    <RequireCustomerSession title="your contact preferences">
      <ContactPreferencesScreen />
    </RequireCustomerSession>
  );
}
