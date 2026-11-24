import { Suspense } from 'react';
import { CardBuyScreen } from '@/components/cards/CardBuyScreen';

// Direct user request — CardBuyScreen now reads `?value=` (to pre-select a
// denomination clicked from Discover's LG Card tab) via useSearchParams(),
// which Next requires a Suspense boundary for.
export default function BuyCardPage() {
  return (
    <Suspense>
      <CardBuyScreen />
    </Suspense>
  );
}
