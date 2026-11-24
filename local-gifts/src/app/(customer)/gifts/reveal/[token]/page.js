/**
 * receive.landing (spec §3, screen 016) — real content, TASK 26 Part B.
 * See src/components/reveal/RevealScreen.jsx for the actual shared UI
 * (also renders the dead/invalid states inline, per this task's Part E).
 */
import { RevealScreen } from '@/components/reveal/RevealScreen';

export default function GiftReceivedLandingPage() {
  return <RevealScreen phase="landing" />;
}
