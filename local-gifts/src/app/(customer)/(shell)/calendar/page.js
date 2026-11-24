'use client';

/**
 * Gift Calendar - PROTECTED: a signed-in customer only (it used to be guest-viewable, holidays only). A guest gets the standard
 * "sign in to see your gift calendar" prompt and returns here after signing in.
 */
import { CalendarScreen } from '@/components/calendar/CalendarScreen';
import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';

export default function Page() {
  return (
    <RequireCustomerSession
      title="your gift calendar"
      next="/calendar"
      body="Create a free account or sign in to keep the moments that matter and get gift ideas in time."
    >
      <CalendarScreen />
    </RequireCustomerSession>
  );
}
