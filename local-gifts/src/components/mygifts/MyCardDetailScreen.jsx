'use client';

/**
 * Review-doc item 6 ("LG Card") — the customer's own card detail/ledger
 * screen (My Gifts → a card item). Reuses `GET /api/lg/me/cards/:cardId`,
 * the SAME `getLgCardLedger` shape admin/public reveal use — one ledger
 * source of truth, never a second computation.
 */
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { CreditCard, CheckCircle2, Clock3, QrCode } from 'lucide-react';
import { PageHeader } from '@/components/customer/PageHeader';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/shared/ErrorState';
import { useLocalization } from '@/providers/LocalizationProvider';
import { formatEuro } from '@/lib/formatCustomer';
import { useMyCardDetailQuery } from '@/hooks/useLgCard';

export function MyCardDetailScreen() {
  const { cardId } = useParams();
  const router = useRouter();
  const { t, locale } = useLocalization();
  const { data: card, isLoading, isError } = useMyCardDetailQuery(cardId);

  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-lg space-y-4 p-6">
        <Skeleton className="h-40 w-full rounded-3xl" />
        <Skeleton className="h-24 w-full rounded-2xl" />
      </div>
    );
  }

  if (isError || !card) {
    return (
      <div className="mx-auto w-full max-w-lg">
        <PageHeader onBack={() => router.back()}><h1 className="text-center text-sm font-medium">{t('cards.reveal.title', 'LocalGifts Card')}</h1></PageHeader>
        <ErrorState title={t('mygifts.card_not_found', 'Could not load this card')} />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-lg pb-10">
      <PageHeader onBack={() => router.back()}>
        <h1 className="text-center text-sm font-medium">{t('cards.reveal.title', 'LocalGifts Card')}</h1>
      </PageHeader>

      <div className="space-y-5 p-4">
        <div className="space-y-3 rounded-3xl bg-gradient-to-br from-primary to-primary/80 p-6 text-center text-primary-foreground shadow-lg">
          <span className="mx-auto flex size-10 items-center justify-center rounded-full bg-white/15">
            <CreditCard className="size-5" aria-hidden="true" />
          </span>
          <p className="text-xs font-semibold uppercase tracking-wide opacity-80">{t('cards.reveal.balance_label', 'Remaining balance')}</p>
          <p className="text-4xl font-extrabold">{formatEuro(card.balance_cents)}</p>
          <p className="text-xs opacity-80">{t('cards.reveal.original_value', 'Original value {amount}').replace('{amount}', formatEuro(card.value_cents))}</p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl border bg-background p-3 text-center shadow-sm">
            <p className="text-xs text-muted-foreground">{t('cards.detail.total_redeemed', 'Total redeemed')}</p>
            <p className="mt-0.5 text-lg font-bold text-navy">{formatEuro(card.total_redeemed_cents)}</p>
          </div>
          <div className="rounded-2xl border bg-background p-3 text-center shadow-sm">
            <p className="text-xs text-muted-foreground">{t('cards.detail.outstanding', 'Outstanding')}</p>
            <p className="mt-0.5 text-lg font-bold text-navy">{formatEuro(card.outstanding_cents)}</p>
          </div>
        </div>

        {card.balance_cents > 0 && card.secure_token && (
          <Link
            href={`/cards/reveal/${card.secure_token}`}
            className="flex items-center justify-center gap-2 rounded-2xl bg-primary py-3 text-sm font-bold text-primary-foreground shadow-sm transition-transform hover:scale-[1.01] active:scale-95"
          >
            <QrCode className="size-4" aria-hidden="true" /> {t('cards.detail.show_qr_cta', 'Show QR to redeem')}
          </Link>
        )}

        <div className="space-y-2">
          <h2 className="text-sm font-bold text-navy">{t('cards.reveal.history_title', 'Transaction history')}</h2>
          {card.redemptions.length === 0 ? (
            <p className="rounded-2xl bg-muted/20 p-4 text-center text-sm text-muted-foreground">
              {t('cards.reveal.no_history', 'No redemptions yet.')}
            </p>
          ) : (
            <ul className="space-y-2">
              {card.redemptions
                .filter((r) => r.result === 'success')
                .map((r) => (
                  <li key={r.id} className="flex items-center gap-3 rounded-2xl border bg-background p-3 shadow-sm">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-success/10 text-success">
                      <CheckCircle2 className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-navy">{r.location?.name ?? t('cards.reveal.unknown_location', 'A business')}</p>
                      <p className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Clock3 className="size-3 shrink-0" aria-hidden="true" />
                        {new Date(r.redeemed_at).toLocaleDateString(locale === 'nl' ? 'nl-NL' : 'en-US', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-bold text-navy">-{formatEuro(r.amount_cents)}</span>
                  </li>
                ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
