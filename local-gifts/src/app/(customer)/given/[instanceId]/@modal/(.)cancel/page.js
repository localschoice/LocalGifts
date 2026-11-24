/**
 * Intercepted /given/[instanceId]/cancel — renders CancelScheduleSheet.jsx
 * ON TOP of the already-mounted Given Detail page, same pattern as
 * @modal/(.)resend/page.js. Non-intercepted fallback: ../../cancel/page.js.
 */
import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';
import { CancelScheduleSheet } from '@/components/given/CancelScheduleSheet';

export default function InterceptedCancelModal() {
  return (
    <RequireCustomerSession title="this Gift">
      <CancelScheduleSheet />
    </RequireCustomerSession>
  );
}
