'use client';

/**
 * A permanent address for the existing "Suggest a local favourite" form, so it stays reachable in LIVE too, when /coming-soon
 * redirects. It opens the same LocalTipDialog the Coming Soon page uses: one form, not a second one.
 */
import { useRouter } from 'next/navigation';
import { LocalTipDialog } from '@/components/coming-soon/LocalTipDialog';

export function SuggestPage() {
  const router = useRouter();
  return <LocalTipDialog open onClose={() => router.push('/')} />;
}
