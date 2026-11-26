import { DemoRevealScreen } from '@/components/reveal/DemoRevealScreen';

/**
 * Public demo Gift Reveal (client request 25 Nov 2026), opened from the brand page "Geef het op jouw manier". Lives in the (customer)
 * group next to /reveal-share: guest-accessible, outside (shell), so no bottom navigation. Static sample data only, no token.
 */
export const metadata = { title: 'Gift Reveal', robots: { index: false, follow: true } };

export default function DemoRevealPage() {
  return <DemoRevealScreen />;
}
