/**
 * checkout.personalise.later (spec §3, screen 006) — real content, TASK 25
 * Part B. See src/components/checkout/PersonaliseScreen.jsx.
 */
import { PersonaliseScreen } from '@/components/checkout/PersonaliseScreen';

export default function PersonaliseLaterPage() {
  // TASK 25 fix: see personalise/now/page.js's own comment.
  return <PersonaliseScreen initialMode="later" />;
}
