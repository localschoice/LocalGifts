'use client';

/**
 * business.menu.structured.review (A4 screen 16). Submitting needs the explicit "complete and accurate" confirmation. The server freezes
 * the revision; a double click can only submit once.
 */
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, X } from 'lucide-react';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useStructuredMenu } from '@/hooks/useStoreContent';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { PageHeader } from '@/components/shared/PageHeader';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, Crumb, FormError, PrimaryButton } from '@/components/business/store/StoreChrome';
import { countMenu, menuReviewChecks } from '@/lib/structuredMenuDraft';
import { fill } from '@/lib/i18n/a4';

function CheckRow({ ok, title, detail }) {
  return (
    <li className="flex items-start gap-3 py-2.5">
      <span className={`flex size-6 shrink-0 items-center justify-center rounded-full ${ok ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
        {ok ? <Check className="size-4" aria-hidden="true" /> : <X className="size-4" aria-hidden="true" />}
      </span>
      <span>
        <span className="block text-sm font-bold text-navy">{title}</span>
        <span className="block text-xs text-muted-foreground">{detail}</span>
      </span>
    </li>
  );
}

export default function RequestMenuReviewPage() {
  const { t } = useBusinessLocalization();
  const router = useRouter();
  const { locationId } = useCurrentLocation();
  const { query, submit } = useStructuredMenu(locationId);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState(null);

  const draft = query.data?.draft;
  const checks = draft ? menuReviewChecks(draft.content) : { categories: false, items: false };
  const complete = checks.categories && checks.items;
  const counts = countMenu(draft?.content);

  async function request() {
    setError(null);
    try {
      await submit.mutateAsync(draft.id);
      router.push('/business/menu/structured');
    } catch (e) {
      const code = e?.response?.data?.error;
      setError(code === 'review_already_open' ? t('A4.menu.review.already_open', 'Another version of this menu is already in review.') : (e?.response?.data?.message ?? t('A4.common.error', 'Something went wrong. Please try again.')));
    }
  }

  return (
    <div className="flex min-h-full flex-col bg-background">
      <PageHeader title={t('A4.menu.review.title', 'Request menu review')} backHref="/business/menu/structured" />
      <div className="space-y-4 p-4">
        <div>
          <Crumb>{t('A4.menu.title', 'Menu & Prices')}</Crumb>
          <p className="mt-1 text-sm text-muted-foreground">{t('A4.menu.review.subtitle', 'Your structured menu is complete. Submit the full version for Admin review.')}</p>
        </div>

        {query.isLoading && <Skeleton className="h-40 w-full rounded-2xl" />}
        {query.isError && <FormError>{t('A4.common.error', 'Something went wrong. Please try again.')}</FormError>}

        {query.data && !draft && (
          <Card>
            <p className="text-sm text-muted-foreground">{t('A4.menu.list.empty_help', 'Create a menu list and request Admin review.')}</p>
            <Link href="/business/menu/structured" className="mt-2 inline-block text-sm font-bold text-primary">{t('A4.menu.review.continue', 'Continue editing')}</Link>
          </Card>
        )}

        {draft && (
          <>
            <Card className={complete ? 'border-emerald-200 bg-emerald-50/70' : 'border-amber-200 bg-amber-50/70'}>
              <p className="text-sm font-bold text-navy">{complete ? t('A4.menu.review.complete', 'Your menu is complete') : t('A4.menu.review.incomplete', 'Your menu is not complete yet')}</p>
              {complete && <p className="text-xs text-muted-foreground">{t('A4.menu.review.all_passed', 'All checks passed')}</p>}
            </Card>
            <Card className="py-1">
              <ul className="divide-y divide-border">
                <CheckRow ok={checks.categories} title={t('A4.menu.review.check_categories', 'All categories completed')} detail={fill(t('A4.menu.structured.counts', '{categories} categories · {items} items'), counts)} />
                <CheckRow ok={checks.items} title={t('A4.menu.review.check_items', 'Menu items and prices added')} detail={fill(t('A4.menu.structured.counts', '{categories} categories · {items} items'), counts)} />
                <CheckRow ok={complete} title={t('A4.menu.review.check_preview', 'Menu preview checked')} detail={t('A4.menu.review.check_preview_help', 'Your submission is saved as a fixed revision')} />
              </ul>
            </Card>
            <Card className="border-amber-200 bg-amber-50/60">
              <p className="text-sm font-bold text-navy">{t('A4.menu.review.what_next', 'What happens after submission?')}</p>
              <p className="mt-1 text-xs text-muted-foreground">{t('A4.menu.review.what_next_help', 'Admin reviews your structured menu. Until approval, only your photo menu remains public.')}</p>
            </Card>
            <label className="flex items-start gap-3 rounded-2xl border border-border bg-card p-4 text-sm text-navy shadow-sm">
              <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5 size-4 accent-[var(--primary)]" />
              {t('A4.menu.confirm_complete', 'I confirm this menu is complete and accurate.')}
            </label>
            <FormError>{error}</FormError>
            <PrimaryButton busy={submit.isPending} disabled={!confirmed || !complete} onClick={request}>{t('A4.menu.request_review', 'Request menu review')}</PrimaryButton>
            <Link href="/business/menu/structured" className="block rounded-xl border border-border py-3 text-center text-sm font-bold text-navy">{t('A4.menu.review.continue', 'Continue editing')}</Link>
            <p className="text-center text-xs text-muted-foreground">{t('A4.menu.review.after', 'After submission: In review. Corrections can be resubmitted.')}</p>
          </>
        )}
      </div>
    </div>
  );
}
