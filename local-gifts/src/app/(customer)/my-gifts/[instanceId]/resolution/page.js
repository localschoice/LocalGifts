'use client';

/**
 * Review #10 (mock D, "What can we do?") - what a customer can ask for when a
 * Gift they already bought can no longer be redeemed. Nothing here happens
 * automatically: each option opens an email to support with the Gift id, and
 * the team decides the outcome by hand (no automatic credit, replacement or
 * refund).
 */
import { useParams, useRouter } from 'next/navigation';
import { ChevronRight, Gift, Wallet, RotateCcw } from 'lucide-react';
import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';
import { PageHeader } from '@/components/customer/PageHeader';
import { useLocalization } from '@/providers/LocalizationProvider';

const SUPPORT_EMAIL = 'support@localgifts.nl';

function ResolutionScreen() {
  const { instanceId } = useParams();
  const router = useRouter();
  const { t } = useLocalization();

  const options = [
    { key: 'replacement', icon: Gift, title: t('resolution.replacement', 'Replacement gift'), hint: t('resolution.replacementHint', 'Choose a similar gift from another business.') },
    { key: 'credit', icon: Wallet, title: t('resolution.credit', 'LG credit'), hint: t('resolution.creditHint', 'Receive the amount as credit for a new gift.') },
    { key: 'refund', icon: RotateCcw, title: t('resolution.refund', 'Refund'), hint: t('resolution.refundHint', 'Ask for your payment back.') },
  ];
  const mailto = (o) =>
    `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Gift ${instanceId}: ${o.title}`)}&body=${encodeURIComponent(`Hello,\n\nMy Gift (${instanceId}) can no longer be redeemed. I would like to ask for: ${o.title}.\n`)}`;

  return (
    <div className="mx-auto w-full max-w-lg pb-8">
      <PageHeader onBack={() => router.back()}>
        <p className="text-center text-sm font-medium">{t('resolution.pageTitle', 'Solution')}</p>
      </PageHeader>
      <div className="space-y-5 p-4">
        <div className="space-y-1 text-center">
          <h1 className="text-xl font-bold text-navy">{t('resolution.title', 'What can we do?')}</h1>
          <p className="text-sm text-muted-foreground">
            {t('resolution.intro', 'This Gift can no longer be redeemed at the original business. Choose below what you would like - our team looks at every request personally.')}
          </p>
        </div>
        <div className="space-y-3">
          {options.map((o) => (
            <a key={o.key} href={mailto(o)} data-testid={`resolution-${o.key}`} className="flex items-center gap-3 rounded-2xl bg-muted/60 p-4 transition-colors hover:bg-primary/5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-background text-primary shadow-sm"><o.icon className="size-5" /></span>
              <span className="flex-1">
                <span className="block font-semibold">{o.title}</span>
                <span className="block text-sm text-muted-foreground">{o.hint}</span>
              </span>
              <ChevronRight className="size-5 text-muted-foreground" aria-hidden="true" />
            </a>
          ))}
        </div>
        <p className="text-center text-xs text-muted-foreground">
          {t('resolution.note', 'Nothing is changed automatically. We reply by email to {email}.').replace('{email}', SUPPORT_EMAIL)}
        </p>
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <RequireCustomerSession title="this Gift">
      <ResolutionScreen />
    </RequireCustomerSession>
  );
}
