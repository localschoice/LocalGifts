import { notFound } from 'next/navigation';
import { LG_CARD_ENABLED } from '@/lib/featureFlags';

// Review #8 - LG Card is offline: every route in this folder answers like it doesn't exist.
export default function LgCardOfflineLayout({ children }) {
  if (!LG_CARD_ENABLED) notFound();
  return children;
}
