'use client';

import { StubPage } from '@/components/shared/StubPage';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

// Dead, unlinked stub — docs/KNOWN_ISSUES.md #31 (confirmed via grep, not
// resurrected). Kept dictionary-driven anyway so its one visible string
// isn't a hardcoded-English holdout if this route is ever reached directly.
export default function Page() {
  const { t } = useBusinessLocalization();
  return (
    <StubPage
      title={t('onboarding.activationBusiness.title', 'Business setup')}
      routeKey="activation.business"
      backHref="/business/activation/plan"
    />
  );
}
