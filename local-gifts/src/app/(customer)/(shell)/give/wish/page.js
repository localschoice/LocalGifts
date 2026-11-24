/**
 * give/wish (LocalGifts 1.0) - Screen 1 "What is the occasion?" (nine Moments). Always reachable by URL, regardless of NEXT_PUBLIC_GIVE3_ENABLED.
 * Suspense: the screen reads ?moment / ?occasion / ?business via useSearchParams.
 */
import { Suspense } from 'react';
import { Give1MomentScreen } from '@/components/give3/Give1MomentScreen';

export default function GiveWishPage() {
  return (
    <Suspense fallback={null}>
      <Give1MomentScreen />
    </Suspense>
  );
}
