/**
 * checkout.success.sent / .scheduled / .self (spec §3, screens 009/010/011)
 * — real content, TASK 25 Part D. ONE payment_id-keyed route (see
 * customerRoutes.js's own TASK 25 correction comment on these 3 screen
 * entries, and CURRENT_TASK_PROMPT.md's "A real routing mismatch" section)
 * — this is also the real Mollie `redirectUrl` target
 * (`payCheckoutIntent`). See src/components/checkout/ThankYouScreen.jsx for
 * the actual variant-picking logic.
 */
import { ThankYouScreen } from '@/components/checkout/ThankYouScreen';

export default function CheckoutThankYouPage() {
  return <ThankYouScreen />;
}
