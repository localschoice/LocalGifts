/**
 * Intercepted /given/[instanceId]/reschedule — renders RescheduleSheet.jsx
 * ON TOP of the already-mounted Given Detail page, same pattern as
 * @modal/(.)resend/page.js. Non-intercepted fallback: ../../reschedule/page.js.
 */
import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';
import { RescheduleSheet } from '@/components/given/RescheduleSheet';

export default function InterceptedRescheduleModal() {
  return (
    <RequireCustomerSession title="this Gift">
      <RescheduleSheet />
    </RequireCustomerSession>
  );
}
