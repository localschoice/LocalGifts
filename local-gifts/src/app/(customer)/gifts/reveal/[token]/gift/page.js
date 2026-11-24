/**
 * receive.reveal.offer / receive.reveal.value (spec §3, screens 017/018) —
 * real content, TASK 26 Part C. ONE route, both type variants rendered
 * conditionally by the real `type` — same consolidation pattern as Gift
 * Detail (TASK 23). See src/components/reveal/RevealScreen.jsx.
 */
import { RevealScreen } from '@/components/reveal/RevealScreen';

export default function GiftRevealPage() {
  return <RevealScreen phase="reveal" />;
}
