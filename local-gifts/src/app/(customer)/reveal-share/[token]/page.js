import { SharedRevealScreen } from '@/components/reveal/SharedRevealScreen';

/** 23 Nov 2026 purchase flow: the Reveal-only link of a Self Receive Gift (no QR code, Gift code, claim or Gift management). */
export const metadata = { robots: { index: false, follow: false } };

export default function RevealSharePage() {
  return <SharedRevealScreen />;
}
