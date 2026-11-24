/**
 * checkout.personalise.self (spec §3, screen 007) — real content, TASK 25
 * Part B. See src/components/checkout/PersonaliseScreen.jsx.
 */
import { PersonaliseScreen } from '@/components/checkout/PersonaliseScreen';

export default function PersonaliseSelfPage() {
  // TASK 25 fix: see personalise/now/page.js's own comment.
  return <PersonaliseScreen initialMode="self" />;
}
