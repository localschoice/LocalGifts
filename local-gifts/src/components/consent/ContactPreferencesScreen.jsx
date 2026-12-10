'use client';

/**
 * Haarlem pilot Q04: "Contactvoorkeuren" in the profile. One row per business (its newest permission): status, maximum frequency,
 * signup date; change the frequency or unsubscribe (the business loses access at once); after a withdrawal or expiry the customer may
 * sign up again themselves, with the same unchecked consent box as on the success screen.
 */
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/components/customer/PageHeader';
import { ListRowsSkeleton } from '@/components/shared/Skeletons';
import { ErrorState } from '@/components/shared/ErrorState';
import { lgCustomerApi } from '@/services/customerApi';
import { useLocalization } from '@/providers/LocalizationProvider';
import { consentCopy } from '@/lib/i18n/consent';

const FREQUENCIES = ['weekly', 'monthly', 'quarterly'];
const KEY = ['contact-consents'];
const STATUS_CLASS = {
  active: 'bg-emerald-600/10 text-emerald-700',
  pending: 'bg-amber-500/10 text-amber-700',
  withdrawn: 'bg-muted text-muted-foreground',
  expired: 'bg-muted text-muted-foreground',
};

function formatDate(iso, locale) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString(locale === 'en' ? 'en-GB' : 'nl-NL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Amsterdam' });
}

function ConsentRow({ item, t, locale }) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [again, setAgain] = useState(false);
  const [freq, setFreq] = useState(null);
  const [agreed, setAgreed] = useState(false);
  const [note, setNote] = useState(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: KEY });
  const fail = () => setNote('cc.prefs.error');

  const change = useMutation({
    mutationFn: (frequency) => lgCustomerApi.changeContactConsent(item.id, frequency),
    onSuccess: () => { setNote('cc.prefs.saved'); refresh(); },
    onError: fail,
  });
  const withdraw = useMutation({
    mutationFn: () => lgCustomerApi.withdrawContactConsent(item.id),
    onSuccess: () => { setConfirming(false); setNote(null); refresh(); },
    onError: fail,
  });
  const resubscribe = useMutation({
    mutationFn: () => lgCustomerApi.resubscribeContactConsent(item.id, { frequency: freq, consent: true, locale }),
    onSuccess: () => { setAgain(false); setNote(null); refresh(); },
    onError: fail,
  });

  const open = ['active', 'pending'].includes(item.status);
  const business = item.business_name;
  return (
    <li className="space-y-3 p-4" data-testid="consent-row" data-status={item.status}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 text-[15px] font-semibold text-navy">{business}</p>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_CLASS[item.status] ?? ''}`} data-testid="consent-status">{t(`cc.status.${item.status}`)}</span>
      </div>
      {item.status === 'active' && item.confirmed_at && <p className="text-xs text-muted-foreground">{t('cc.prefs.since', { date: formatDate(item.confirmed_at, locale) })}</p>}
      {item.status === 'pending' && <p className="text-xs text-muted-foreground">{t('cc.prefs.pendingNote', { email: item.email })}</p>}

      {open && (
        <label className="block">
          <span className="text-xs font-semibold text-muted-foreground">{t('cc.prefs.frequency')}</span>
          <select
            value={item.frequency}
            onChange={(e) => change.mutate(e.target.value)}
            disabled={change.isPending}
            className="mt-1 h-11 w-full rounded-xl border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            data-testid="consent-frequency"
          >
            {FREQUENCIES.map((f) => <option key={f} value={f}>{t(`cc.freq.${f}`)}</option>)}
          </select>
        </label>
      )}

      {open && !confirming && (
        <button type="button" onClick={() => setConfirming(true)} className="min-h-11 text-sm font-semibold text-destructive underline-offset-2 hover:underline" data-testid="consent-withdraw">
          {t('cc.prefs.withdraw')}
        </button>
      )}
      {open && confirming && (
        <div className="rounded-xl bg-muted/60 p-3" role="group" aria-label={t('cc.prefs.withdraw')}>
          <p className="text-sm text-foreground">{t('cc.prefs.withdrawConfirm', { business })}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => withdraw.mutate()} disabled={withdraw.isPending} className="min-h-11 rounded-lg bg-destructive px-4 text-sm font-bold text-white" data-testid="consent-withdraw-yes">{t('cc.prefs.withdrawYes')}</button>
            <button type="button" onClick={() => setConfirming(false)} className="min-h-11 rounded-lg border border-border px-4 text-sm font-semibold">{t('cc.prefs.cancel')}</button>
          </div>
        </div>
      )}

      {!open && !again && (
        <button type="button" onClick={() => setAgain(true)} className="min-h-11 text-sm font-semibold text-primary underline-offset-2 hover:underline" data-testid="consent-resubscribe">
          {t('cc.prefs.resubscribe')}
        </button>
      )}
      {!open && again && (
        <form className="space-y-2 rounded-xl bg-muted/40 p-3" onSubmit={(e) => { e.preventDefault(); if (freq && agreed) resubscribe.mutate(); }}>
          <fieldset className="space-y-1">
            <legend className="text-xs font-semibold text-muted-foreground">{t('cc.prefs.frequency')}</legend>
            {FREQUENCIES.map((f) => (
              <label key={f} className="flex min-h-11 items-center gap-3">
                <input type="radio" name={`freq-${item.id}`} checked={freq === f} onChange={() => setFreq(f)} className="size-4 accent-primary" />
                <span className="text-sm">{t(`cc.freq.${f}`)}</span>
              </label>
            ))}
          </fieldset>
          <label className="flex items-start gap-3">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-primary" data-testid="consent-resubscribe-box" />
            <span className="text-sm">{t('cc.q04.consent', { business })}</span>
          </label>
          <button type="submit" disabled={!freq || !agreed || resubscribe.isPending} className="flex h-11 w-full items-center justify-center rounded-xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-50">
            {t('cc.q04.submit')}
          </button>
        </form>
      )}
      {note && <p role="status" className={`text-xs ${note === 'cc.prefs.saved' ? 'text-emerald-700' : 'text-destructive'}`}>{t(note)}</p>}
    </li>
  );
}

export function ContactPreferencesScreen() {
  const router = useRouter();
  const { locale } = useLocalization();
  const t = consentCopy(locale);
  const { data, isLoading, isError } = useQuery({ queryKey: KEY, queryFn: () => lgCustomerApi.myContactConsents().then((r) => r.data), retry: false });

  return (
    <div className="mx-auto w-full max-w-lg pb-8" data-testid="contact-preferences">
      <PageHeader onBack={() => router.back()}>
        <h1 className="text-center text-sm font-medium">{t('cc.prefs.title')}</h1>
      </PageHeader>
      <div className="space-y-4 p-4">
        <p className="text-sm text-muted-foreground">{t('cc.prefs.intro')}</p>
        {isLoading && <ListRowsSkeleton />}
        {isError && <ErrorState title={t('cc.prefs.error')} />}
        {data && !data.available && <p className="rounded-2xl bg-muted p-4 text-sm text-muted-foreground">{t('cc.prefs.unavailable')}</p>}
        {data?.available && !data.items.length && <p className="rounded-2xl bg-muted p-4 text-sm text-muted-foreground" data-testid="consent-empty">{t('cc.prefs.empty')}</p>}
        {data?.available && data.items.length > 0 && (
          <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
            {data.items.map((item) => <ConsentRow key={item.id} item={item} t={t} locale={locale} />)}
          </ul>
        )}
      </div>
    </div>
  );
}
