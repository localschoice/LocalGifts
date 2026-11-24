/**
 * Intercepted /given/[instanceId]/resend — renders ResendSheet.jsx ON TOP
 * of the already-mounted Given Detail page when reached via a client-side
 * navigation, same pattern as (shell)/@modal/(.)discover/filters/page.js.
 * The non-intercepted fallback (hard load / shared link) lives at
 * ../../resend/page.js.
 */
import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';
import { ResendSheet } from '@/components/given/ResendSheet';

export default function InterceptedResendModal() {
  return (
    <RequireCustomerSession title="this Gift">
      <ResendSheet />
    </RequireCustomerSession>
  );
}
