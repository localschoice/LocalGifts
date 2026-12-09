'use client';

/**
 * Mollie Connect (8 Dec 2026) on the onboarding Activate step (approved_awaiting_payment / paid_awaiting_activation): a compact card that
 * links to the Payments page, or "✓ Mollie gekoppeld" once the account can receive payments. The Payments page is an allowed onboarding
 * route for exactly these two statuses (lib/auth/onboardingRoute.js MOLLIE_PAYMENTS_ROUTE).
 */
import Link from 'next/link';
import { CheckCircle2, ChevronRight, Link2 } from 'lucide-react';
import { useMollieStatus } from '@/hooks/useMollieConnect';
import { mollieDisplayState } from '@/lib/mollieConnect';
import { MOLLIE_PAYMENTS_ROUTE } from '@/lib/auth/onboardingRoute';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

export function MollieConnectCard() {
  const { t } = useBusinessLocalization();
  const { data: status } = useMollieStatus();
  const ready = !!status?.ready;
  const state = status ? mollieDisplayState(status) : null;
  // Not linked yet (or status unknown): the plain call to action; any in-between state shows that state's own short title.
  const subtitle = ready
    ? null
    : state && state !== 'not_connected'
      ? t(`mc.state.${state}.title`, '')
      : t('mc.ob.body', 'Payments for your Gifts go straight to your own Mollie account.');

  return (
    <Link
      href={MOLLIE_PAYMENTS_ROUTE}
      data-testid="onboarding-mollie-card"
      data-ready={ready ? 'true' : 'false'}
      className={`flex min-h-14 items-center gap-3 rounded-2xl border p-3 text-left transition-colors hover:bg-muted/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${ready ? 'border-success/30 bg-success/5' : 'border-primary/40 bg-card'}`}
    >
      <span className={`flex size-10 shrink-0 items-center justify-center rounded-full ${ready ? 'bg-success/15 text-success' : 'bg-primary/10 text-primary'}`}>
        {ready ? <CheckCircle2 className="size-5" aria-hidden="true" /> : <Link2 className="size-5" aria-hidden="true" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-navy">{ready ? `✓ ${t('mc.ob.ready', 'Mollie linked')}` : t('mc.ob.title', 'Link your Mollie account')}</span>
        {subtitle && <span className="mt-0.5 block text-xs text-muted-foreground">{subtitle}</span>}
        {ready && status.organization_name && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{status.organization_name}</span>}
      </span>
      <span className="sr-only">{t('mc.ob.cta', 'Go to Payments')}</span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </Link>
  );
}
