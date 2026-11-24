/**
 * checkout.personalise.now (spec §3, screen 005) — real content, TASK 25
 * Part B. See src/components/checkout/PersonaliseScreen.jsx for the actual
 * shared UI (one screen covers all 3 personalise routes).
 */
import { PersonaliseScreen } from '@/components/checkout/PersonaliseScreen';

export default function PersonaliseNowPage() {
  // TASK 25 fix: giftId is read via useParams() inside the client
  // component itself — this file is a Server Component wrapper, and
  // `params` is a Promise in this Next.js version (can't destructure it
  // directly here without making this an async component); see
  // PersonaliseScreen.jsx's own comment for the full reasoning.
  return <PersonaliseScreen initialMode="now" />;
}
