'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { StorePreview } from '@/components/business/StorePreview';
import { useBusinessSession } from '@/hooks/useBusinessSession';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { useGiftWizardStore } from '@/stores/giftWizardStore';
import { ONBOARDING_ENTRY_ROUTE, RETURN_FOCUS_KEY, resolveStorePreviewReturn } from '@/lib/storePreview';
import { PLACE_TAB_VALUES } from '@/components/place/placeConstants';

function StorePreviewRoute() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { t } = useBusinessLocalization();
  const { data: session } = useBusinessSession();
  const hasWizardDraft = useGiftWizardStore((s) => !!s.type);

  // The wizard store rehydrates from sessionStorage after the first render, so `from` is only judged once mounted.
  const [mounted, setMounted] = useState(false);
  useEffect(() => { queueMicrotask(() => setMounted(true)); }, []);

  const returnPath = resolveStorePreviewReturn(searchParams.get('from'), { hasWizardDraft, readiness: session?.onboarding_readiness });

  function exit() {
    try { sessionStorage.setItem(RETURN_FOCUS_KEY, '1'); } catch { /* focus return is a nicety; never block the exit */ }
    router.push(returnPath ?? ONBOARDING_ENTRY_ROUTE);
  }

  // The active tab lives in `?tab=`, as on the public Store Page, so it survives a refresh.
  const tabParam = searchParams.get('tab');
  const activeTab = PLACE_TAB_VALUES.includes(tabParam) ? tabParam : 'overview';
  function setActiveTab(tab) {
    const params = new URLSearchParams(searchParams.toString());
    if (tab === 'overview') params.delete('tab'); else params.set('tab', tab);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  return (
    <StorePreview
      activeTab={activeTab}
      onTabChange={setActiveTab}
      onExit={exit}
      returnNotice={mounted && !returnPath ? t('a3.preview.returnError', 'We could not reopen your previous step. Return to onboarding.') : null}
    />
  );
}

// useSearchParams needs its own Suspense boundary (same reason as (protected)/layout.js).
export default function StorePreviewPage() {
  return (
    <Suspense fallback={null}>
      <StorePreviewRoute />
    </Suspense>
  );
}
