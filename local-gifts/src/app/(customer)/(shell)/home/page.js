/**
 * Home — direct user request (2026-09-11), reference: the client's own
 * homepage mock. Real content, replacing TASK 9's "under construction"
 * placeholder — see src/components/home/HomeScreen.jsx for the actual
 * UI/logic and its own header comment for what's real vs. deliberately
 * omitted (no fabricated content).
 *
 * `guestAccessible` unchanged from the original stub — Home appears in
 * both the logged-in and logged-out tab sets, and every real destination
 * this page links to (Discover, Give, sign-up) is itself guest-accessible.
 */
import { HomeScreen } from '@/components/home/HomeScreen';

export default function Page() {
  return <HomeScreen />;
}
