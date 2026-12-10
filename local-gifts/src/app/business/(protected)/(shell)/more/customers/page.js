'use client';

/**
 * Haarlem pilot (10 Dec 2026): Meer -> Klanten. Owners and managers only (the server checks too).
 * Three customer totals for the chosen period (verified redeemers only, see BACKEND/services/business.customers.service.js), an
 * optional Q03 summary behind the privacy thresholds, and the active verified email contacts (all time, newest first).
 * No export, no individual answers. An unsupported metric reads "Nog niet beschikbaar", never a false 0.
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/shared/PageHeader';
import { StatCardSkeleton } from '@/components/shared/Skeletons';
import { useSession } from '@/hooks/useSession';
import { useCurrentLocation } from '@/hooks/useLocations';
import { customersApi } from '@/services/api';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { consentCopy } from '@/lib/i18n/consent';

const PERIODS = ['7d', '30d', '90d', '365d'];
const CARD = 'rounded-2xl border border-border bg-card p-4 shadow-sm';

function formatDate(iso, locale) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString(locale === 'en' ? 'en-GB' : 'nl-NL', { day: '2-digit', month: 'short', timeZone: 'Europe/Amsterdam' });
}

function Metric({ label, value, available, t, big = false, testId }) {
  return (
    <div data-testid={testId}>
      <p className={`font-semibold text-muted-foreground ${big ? 'text-sm' : 'text-xs'}`}>{label}</p>
      {available ? (
        <p className={`font-extrabold text-navy ${big ? 'text-4xl' : 'text-2xl'}`} data-testid={`${testId}-value`}>{value}</p>
      ) : (
        <p className="mt-1 text-sm font-semibold text-muted-foreground" data-testid={`${testId}-na`}>{t('kl.notAvailable')}</p>
      )}
    </div>
  );
}

export default function CustomersPage() {
  const { locale } = useBusinessLocalization();
  const t = consentCopy(locale);
  const { data: session, isLoading: sessionLoading } = useSession();
  const { locationId } = useCurrentLocation();
  const [period, setPeriod] = useState('30d');
  const allowed = ['owner', 'manager'].includes(session?.role);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['business-customers', locationId, period],
    queryFn: () => customersApi.get(locationId, period).then((r) => r.data),
    enabled: !!locationId && allowed,
    retry: false,
  });

  const header = <PageHeader title={t('kl.title')} backHref="/business/more" />;

  if (sessionLoading || (allowed && (!locationId || isLoading))) {
    return <div className="flex min-h-full flex-col">{header}<div className="space-y-3 p-4"><StatCardSkeleton /><StatCardSkeleton /></div></div>;
  }
  if (!allowed) {
    return (
      <div className="flex min-h-full flex-col">{header}
        <p className="m-4 rounded-2xl bg-muted p-4 text-sm text-muted-foreground" data-testid="customers-no-access">{t('kl.noAccess')}</p>
      </div>
    );
  }
  if (isError || !data) {
    return (
      <div className="flex min-h-full flex-col">{header}
        <div className="m-4 rounded-2xl bg-muted p-4 text-sm">
          <p className="text-muted-foreground">{t('kl.error')}</p>
          <button type="button" onClick={() => refetch()} className="mt-2 min-h-11 font-semibold text-primary underline">{t('kl.retry')}</button>
        </div>
      </div>
    );
  }

  const counts = data.counts ?? { available: false };
  const total = counts.available ? counts.recognised : 0;
  const share = total ? Math.round((counts.new / total) * 100) : 0;
  const contacts = data.contacts?.items ?? [];

  return (
    <div className="flex min-h-full flex-col bg-background" data-testid="customers-page">
      {header}
      <div className="space-y-4 p-4 pb-8">
        <label className="block">
          <span className="sr-only">{t('kl.period.label')}</span>
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="h-11 w-full rounded-xl border border-border bg-card px-3 text-sm font-semibold text-navy shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:w-64"
            data-testid="customers-period"
          >
            {PERIODS.map((p) => <option key={p} value={p}>{t(`kl.period.${p}`)}</option>)}
          </select>
        </label>

        <section className={CARD} aria-labelledby="kl-recognised">
          <h2 id="kl-recognised" className="sr-only">{t('kl.recognised')}</h2>
          <Metric big label={t('kl.recognised')} value={counts.recognised} available={counts.available} t={t} testId="kl-recognised" />
          {counts.available && total > 0 && (
            <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
              <span className="bg-primary" style={{ width: `${share}%` }} />
              <span className="flex-1 bg-navy" />
            </div>
          )}
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Metric label={t('kl.new')} value={counts.new} available={counts.available} t={t} testId="kl-new" />
            <Metric label={t('kl.returning')} value={counts.returning} available={counts.available} t={t} testId="kl-returning" />
          </div>
        </section>
        <div className="space-y-1 px-1 text-xs text-muted-foreground">
          <p>{t('kl.basis')}</p>
          <p data-testid="kl-returning-note">{t('kl.returningNote')}</p>
        </div>

        <section className={CARD} aria-labelledby="kl-feedback" data-testid="kl-feedback" data-status={data.feedback?.status}>
          <h2 id="kl-feedback" className="text-base font-bold text-navy">{t('kl.feedback.title')}</h2>
          {data.feedback?.status === 'ok' ? (
            <ul className="mt-2 space-y-1">
              {data.feedback.metrics.map((m) => (
                <li key={m.key} className="text-sm text-foreground" data-testid={`kl-feedback-${m.key}`}>
                  <span className="font-bold text-navy">{m.count}</span> {t('kl.feedback.of', { n: String(data.feedback.respondents) })}: {t(`kl.feedback.${m.key}`)}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground" data-testid="kl-feedback-neutral">{t('kl.feedback.insufficient')}</p>
          )}
        </section>

        <section className={CARD} aria-labelledby="kl-contacts" data-testid="kl-contacts">
          <div className="flex items-baseline justify-between gap-2">
            <h2 id="kl-contacts" className="text-base font-bold text-navy">{t('kl.contacts.title')}</h2>
            {contacts.length > 0 && <span className="text-sm font-semibold text-primary">{t('kl.contacts.active', { n: String(contacts.length) })}</span>}
          </div>
          <p className="text-xs text-muted-foreground">{t('kl.contacts.subtitle')}</p>
          {contacts.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground" data-testid="kl-contacts-empty">{t('kl.contacts.empty')}</p>
          ) : (
            <table className="mt-3 w-full table-fixed text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="w-[55%] py-2 font-semibold">{t('kl.contacts.email')}</th>
                  <th className="py-2 font-semibold">{t('kl.contacts.freq')}</th>
                  <th className="py-2 text-right font-semibold">{t('kl.contacts.date')}</th>
                </tr>
              </thead>
              <tbody>
                {contacts.map((c) => (
                  <tr key={`${c.email}-${c.signed_up_at}`} className="border-b border-border/60 last:border-0" data-testid="kl-contact-row">
                    <td className="truncate py-2 pr-2" title={c.email}>{c.email}</td>
                    <td className="py-2">{t(`kl.freq.${c.frequency}`)}</td>
                    <td className="py-2 text-right tabular-nums">{formatDate(c.signed_up_at, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="mt-3 rounded-xl bg-muted/60 p-3 text-xs text-muted-foreground" data-testid="kl-contacts-duty">{t('kl.contacts.duty')}</p>
        </section>
      </div>
    </div>
  );
}
