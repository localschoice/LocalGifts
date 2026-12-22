'use client';

/**
 * Meer -> Klanten. Owners and managers only (the server checks too).
 * Customers V2.1 (21 Dec 2026): period selector -> one overview card (recognisable, new, returning via LocalGifts, returning share,
 * average redeemed value per customer) -> Customer activity Top 5 (Recent / Gift count / Gift value) -> repeat intention -> contacts
 * (collapsed). Counting rules live in BACKEND/services/business.customers.service.js. An unsupported metric reads "Nog niet
 * beschikbaar" and an undefined ratio or unknown value "—", never a false 0. No export, no individual feedback answers.
 */
import { useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { ChevronDown, Info } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { StatCardSkeleton } from '@/components/shared/Skeletons';
import { useSession } from '@/hooks/useSession';
import { useCurrentLocation } from '@/hooks/useLocations';
import { customersApi } from '@/services/api';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { consentCopy } from '@/lib/i18n/consent';

const PERIODS = ['7d', '30d', '90d', '365d'];
const SORTS = ['recent', 'count', 'value'];
const CARD = 'rounded-2xl border border-border bg-card p-4';
const DASH = '—';

const intlLocale = (locale) => (locale === 'en' ? 'en-GB' : 'nl-NL');

function formatDate(iso, locale, timeZone) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString(intlLocale(locale), { day: '2-digit', month: 'short', timeZone });
}

/** "17 dec. 2026 · 14:32" in the business's own timezone. */
function formatDateTime(iso, locale, timeZone) {
  const d = new Date(iso);
  const date = d.toLocaleDateString(intlLocale(locale), { day: 'numeric', month: 'short', year: 'numeric', timeZone });
  const time = d.toLocaleTimeString(intlLocale(locale), { hour: '2-digit', minute: '2-digit', hour12: false, timeZone });
  return `${date} · ${time}`;
}

/** €285 / €42,50 (NL) / €42.50 (EN); "—" when unknown. */
function formatMoney(cents, locale) {
  if (cents == null) return DASH;
  const whole = cents % 100 === 0;
  const n = (cents / 100).toLocaleString(intlLocale(locale), { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
  return `€${n}`;
}

function formatPct(value, locale) {
  if (value == null) return DASH;
  return `${value.toLocaleString(intlLocale(locale), { maximumFractionDigits: 1 })}%`;
}

function Metric({ label, value, available, t, big = false, info, testId }) {
  const [open, setOpen] = useState(false);
  return (
    <div data-testid={testId}>
      <p className={`font-semibold text-muted-foreground ${big ? 'text-sm' : 'text-xs'}`}>
        {label}
        {info && (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-label={t('kl.info.label', { label })}
            className="ml-0.5 inline-flex size-6 items-center justify-center rounded-full align-middle text-muted-foreground hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            data-testid={`${testId}-info`}
          >
            <Info className="size-3.5" aria-hidden="true" />
          </button>
        )}
      </p>
      {available ? (
        <p className={`font-extrabold tabular-nums text-navy ${big ? 'text-3xl' : 'text-2xl'}`} data-testid={`${testId}-value`}>{value}</p>
      ) : (
        <p className="mt-1 text-sm font-semibold text-muted-foreground" data-testid={`${testId}-na`}>{t('kl.notAvailable')}</p>
      )}
      {open && <p className="mt-1 text-xs text-muted-foreground" data-testid={`${testId}-info-text`}>{info}</p>}
    </div>
  );
}

function ActivityRow({ row, locale, timeZone, t }) {
  const label = row.name || t('kl.activity.customer', { ref: row.reference });
  return (
    <li className="flex items-center gap-3 border-b border-border/60 py-2 last:border-0" data-testid="kl-activity-row">
      <span className="w-4 shrink-0 text-sm font-semibold tabular-nums text-muted-foreground">{row.rank}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-navy" data-testid="kl-activity-name">{label}</p>
        <p className="text-xs tabular-nums text-muted-foreground" data-testid="kl-activity-date">{formatDateTime(row.last_redeemed_at, locale, timeZone)}</p>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-sm font-bold tabular-nums text-navy" data-testid="kl-activity-value">{formatMoney(row.value_cents, locale)}</p>
        <p className="text-xs text-muted-foreground" data-testid="kl-activity-gifts">
          {row.gift_count === 1 ? t('kl.activity.gifts.one') : t('kl.activity.gifts.other', { n: String(row.gift_count) })}
        </p>
      </div>
    </li>
  );
}

export default function CustomersPage() {
  const { locale } = useBusinessLocalization();
  const t = consentCopy(locale);
  const { data: session, isLoading: sessionLoading } = useSession();
  const { locationId } = useCurrentLocation();
  const [period, setPeriod] = useState('30d');
  const [sort, setSort] = useState('recent');
  const [contactsOpen, setContactsOpen] = useState(false);
  const allowed = ['owner', 'manager'].includes(session?.role);

  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ['business-customers', locationId, period, sort],
    queryFn: () => customersApi.get(locationId, period, sort).then((r) => r.data),
    enabled: !!locationId && allowed,
    placeholderData: keepPreviousData, // keep the page while a period / sort change loads
    retry: false,
  });

  const header = <PageHeader title={t('kl.title')} backHref="/business/more" />;

  if (sessionLoading || (allowed && (!locationId || isLoading))) {
    return <div className="flex min-h-full flex-col">{header}<div className="space-y-3 p-4" data-testid="customers-loading"><StatCardSkeleton /><StatCardSkeleton /></div></div>;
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
        <div className="m-4 rounded-2xl bg-muted p-4 text-sm" data-testid="customers-error">
          <p className="text-muted-foreground">{t('kl.error')}</p>
          <button type="button" onClick={() => refetch()} className="mt-2 min-h-11 font-semibold text-primary underline">{t('kl.retry')}</button>
        </div>
      </div>
    );
  }

  const counts = data.counts ?? { available: false };
  const activity = data.activity ?? { available: false, items: [] };
  const timeZone = data.timezone || 'Europe/Amsterdam';
  const contacts = data.contacts?.items ?? [];
  const fb = data.feedback ?? {}; // never undefined: the React compiler reads fb.respondents as a memo key even when no metric shows
  const fbReturn = fb?.status === 'ok' ? fb.metrics.find((m) => m.key === 'would_return') : null;
  const fbGive = fb?.status === 'ok' ? fb.metrics.find((m) => m.key === 'would_give') : null;
  const pctOf = (m) => formatPct(Math.round((m.count / fb.respondents) * 100), locale);

  return (
    <div className="flex min-h-full flex-col bg-background" data-testid="customers-page">
      {header}
      <div className={`space-y-3 p-4 pb-8 transition-opacity ${isFetching ? 'opacity-70' : ''}`} aria-busy={isFetching}>
        <label className="block">
          <span className="sr-only">{t('kl.period.label')}</span>
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="h-11 w-full rounded-xl border border-border bg-card px-3 text-sm font-semibold text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:w-64"
            data-testid="customers-period"
          >
            {PERIODS.map((p) => <option key={p} value={p}>{t(`kl.period.${p}`)}</option>)}
          </select>
        </label>

        <section className={CARD} aria-labelledby="kl-recognised" data-testid="kl-overview">
          <h2 id="kl-recognised" className="sr-only">{t('kl.recognised')}</h2>
          <Metric big label={t('kl.recognised')} value={counts.recognised} available={counts.available} t={t} info={t('kl.info.recognised')} testId="kl-recognised" />
          <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3">
            <Metric label={t('kl.new')} value={counts.new} available={counts.available} t={t} info={t('kl.info.new')} testId="kl-new" />
            <div className="border-l border-border pl-4">
              <Metric label={t('kl.returning')} value={counts.returning} available={counts.available} t={t} info={t('kl.returningNote')} testId="kl-returning" />
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-x-4 border-t border-border pt-3">
            <Metric label={t('kl.returningPct')} value={formatPct(counts.returning_pct, locale)} available={counts.available} t={t} info={t('kl.info.returningPct')} testId="kl-returning-pct" />
            <div className="border-l border-border pl-4">
              <Metric label={t('kl.avgValue')} value={formatMoney(counts.avg_value_cents, locale)} available={counts.available} t={t} info={t('kl.info.avgValue')} testId="kl-avg-value" />
            </div>
          </div>
        </section>

        <section className={CARD} aria-labelledby="kl-activity" data-testid="kl-activity" data-sort={activity.sort ?? sort}>
          <h2 id="kl-activity" className="text-base font-bold text-navy">{t('kl.activity.title')}</h2>
          <p className="text-xs text-muted-foreground" data-testid="kl-activity-subtitle">{t(`kl.activity.sub.${sort}`)}</p>
          <div role="group" aria-label={t('kl.activity.sortLabel')} className="mt-3 grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
            {SORTS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSort(s)}
                aria-pressed={sort === s}
                className={`min-h-9 rounded-lg px-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${sort === s ? 'bg-navy text-white' : 'text-muted-foreground hover:text-navy'}`}
                data-testid={`kl-sort-${s}`}
              >
                {t(`kl.activity.sort.${s}`)}
              </button>
            ))}
          </div>
          {!activity.available ? (
            <p className="mt-3 text-sm font-semibold text-muted-foreground" data-testid="kl-activity-na">{t('kl.notAvailable')}</p>
          ) : activity.items.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground" data-testid="kl-activity-empty">{t('kl.activity.empty')}</p>
          ) : (
            <ol className="mt-2" data-testid="kl-activity-list">
              {activity.items.map((row) => <ActivityRow key={row.reference} row={row} locale={locale} timeZone={timeZone} t={t} />)}
            </ol>
          )}
        </section>

        <section className={CARD} aria-labelledby="kl-feedback" data-testid="kl-feedback" data-status={fb?.status}>
          <div className="flex items-baseline justify-between gap-2">
            <h2 id="kl-feedback" className="text-base font-bold text-navy">{t('kl.feedback.title')}</h2>
            {fbReturn && <span className="text-xl font-extrabold tabular-nums text-navy" data-testid="kl-feedback-pct">{pctOf(fbReturn)}</span>}
          </div>
          {fbReturn ? (
            <p className="text-xs text-muted-foreground" data-testid="kl-feedback-would_return">{t('kl.feedback.responses', { n: String(fb.respondents) })}</p>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground" data-testid="kl-feedback-neutral">{t('kl.feedback.insufficient')}</p>
          )}
          {fbGive && <p className="mt-1 text-xs text-muted-foreground" data-testid="kl-feedback-would_give">{t('kl.feedback.give', { pct: pctOf(fbGive) })}</p>}
        </section>

        <section className={CARD} aria-labelledby="kl-contacts" data-testid="kl-contacts">
          <button
            type="button"
            onClick={() => setContactsOpen((v) => !v)}
            aria-expanded={contactsOpen}
            aria-controls="kl-contacts-body"
            className="-m-1 flex w-[calc(100%+0.5rem)] min-h-11 items-center justify-between gap-2 rounded-xl p-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            data-testid="kl-contacts-toggle"
          >
            <h2 id="kl-contacts" className="text-base font-bold text-navy">{t('kl.contacts.title')}</h2>
            <span className="flex items-center gap-1 text-sm font-semibold text-navy">
              <span data-testid="kl-contacts-count">{contacts.length ? t('kl.contacts.active', { n: String(contacts.length) }) : t('kl.contacts.none')}</span>
              <ChevronDown className={`size-4 transition-transform ${contactsOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
              <span className="sr-only">{contactsOpen ? t('kl.contacts.hide') : t('kl.contacts.show')}</span>
            </span>
          </button>
          {contactsOpen && (
            <div id="kl-contacts-body" data-testid="kl-contacts-body">
              <p className="mt-2 text-xs text-muted-foreground">{t('kl.contacts.subtitle')}</p>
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
                        <td className="py-2 text-right tabular-nums">{formatDate(c.signed_up_at, locale, timeZone)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p className="mt-3 text-xs text-muted-foreground" data-testid="kl-contacts-consent">{t('kl.contacts.consentNote')}</p>
              <p className="mt-2 rounded-xl bg-muted/60 p-3 text-xs text-muted-foreground" data-testid="kl-contacts-duty">{t('kl.contacts.duty')}</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
