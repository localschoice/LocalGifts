'use client';

/**
 * The purchased Gift's own terms, read from the snapshot frozen at purchase (GET /api/lg/gift-terms/:token), so they survive later edits
 * or removal of the public Gift. Also the live place a printed card points to: this page shows the current status and balance, a saved
 * image never does. An older Gift has no snapshot; the page then says it shows current terms rather than implying they were frozen.
 */
import { useQuery } from '@tanstack/react-query';
import { Check, ShieldCheck } from 'lucide-react';
import { CustomerLanguageToggle } from '@/components/shared/CustomerLanguageToggle';
import { useLocalization } from '@/providers/LocalizationProvider';
import { lgCustomerApi } from '@/services/customerApi';
import { VoucherCardFront } from '@/components/voucher/VoucherCardFront';
import { voucherCopy } from '@/lib/voucher/copy';
import { cardDate, fullAmount } from '@/lib/voucher/format';

const pick = (locale, nl, en) => (locale === 'en' ? en || nl : nl || en) ?? '';

function Fact({ label, value }) {
  if (value == null || value === '') return null;
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-semibold text-navy">{value}</dd>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <section className="rounded-2xl bg-card p-4 shadow-sm ring-1 ring-black/5">
      <h2 className="mb-2 text-base font-bold text-navy">{title}</h2>
      {children}
    </section>
  );
}

export function PurchasedTermsScreen({ token }) {
  const { locale } = useLocalization();
  const t = voucherCopy(locale);
  const query = useQuery({
    queryKey: ['gift-terms', token],
    queryFn: () => lgCustomerApi.giftTerms(token).then((res) => res.data),
    retry: false,
  });

  const shell = (children) => (
    <main className="mx-auto w-full max-w-lg space-y-4 p-4 pb-12">
      <div className="flex justify-end"><CustomerLanguageToggle /></div>
      {children}
    </main>
  );

  if (query.isLoading) return shell(<div className="h-48 animate-pulse rounded-2xl bg-muted" role="status" aria-label="…" />);

  if (query.isError) {
    const notFound = query.error?.response?.status === 404 || query.error?.response?.status === 400;
    return shell(
      <div className="rounded-2xl bg-card p-6 text-center shadow-sm ring-1 ring-black/5">
        <h1 className="text-xl font-extrabold text-navy">{notFound ? t('voucher.terms.not_found_title') : t('voucher.terms.load_error')}</h1>
        {notFound
          ? <p className="mt-2 text-sm text-muted-foreground">{t('voucher.terms.not_found_body')}</p>
          : <button type="button" onClick={() => query.refetch()} className="mt-4 min-h-11 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground">{t('voucher.terms.retry')}</button>}
      </div>
    );
  }

  const data = query.data;
  const gift = data.gift ?? {};
  const business = data.business ?? {};
  const isValue = gift.type === 'value';
  const title = pick(locale, gift.title_nl, gift.title_en);
  const conditions = pick(locale, gift.conditions_nl, gift.conditions_en);
  const description = pick(locale, gift.description_nl, gift.description_en);
  const inclusions = (gift.inclusions ?? []).map((item) => (typeof item === 'string' ? item : pick(locale, item.label_nl ?? item.text, item.label_en ?? item.text))).filter(Boolean);
  const card = {
    type: gift.type,
    theme: data.theme,
    status: data.status,
    businessName: business.name ?? '',
    city: business.city ?? '',
    slogan: pick(locale, data.slogan_nl, data.slogan_en),
    imageUrl: gift.image_url ?? null,
    title,
    originalCents: data.original_cents,
  };

  return shell(
    <>
      <VoucherCardFront card={card} locale={locale} />
      <div>
        <h1 className="text-2xl font-extrabold leading-tight text-navy">{t('voucher.terms.title')}</h1>
        <p className="mt-1 text-sm font-semibold text-navy">{title}{business.name ? ` · ${business.name}` : ''}</p>
        <p className="mt-2 flex items-start gap-2 text-sm text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {data.is_snapshot ? t('voucher.terms.intro') : t('voucher.terms.legacy_intro')}
        </p>
        {data.is_snapshot && data.captured_at && <p className="mt-1 text-xs text-muted-foreground">{t('voucher.terms.saved_on', { date: cardDate(data.captured_at) })}</p>}
      </div>

      <Section title={t('voucher.terms.current')}>
        <dl>
          <Fact label={t('voucher.terms.current')} value={t(`voucher.status.${data.status}`)} />
          {isValue && <Fact label={t('voucher.terms.original')} value={fullAmount(data.original_cents, locale)} />}
          {isValue && <Fact label={t('voucher.terms.remaining')} value={data.remaining_cents == null ? null : fullAmount(data.remaining_cents, locale)} />}
          {!isValue && data.reference_value_cents ? <Fact label={t('voucher.terms.reference')} value={fullAmount(data.reference_value_cents, locale)} /> : null}
          <Fact label={t('voucher.terms.issued')} value={cardDate(data.issued_at)} />
          <Fact label={t('voucher.terms.valid_until')} value={data.expires_at ? cardDate(data.expires_at) : (data.issued_at ? t('voucher.no_expiry') : t('voucher.after_delivery'))} />
          <Fact label={t('voucher.id_label')} value={data.gift_id} />
        </dl>
      </Section>

      {description && <Section title={t('voucher.terms.about')}><p className="whitespace-pre-line text-sm text-navy">{description}</p></Section>}

      {inclusions.length > 0 && (
        <Section title={t('voucher.terms.includes')}>
          <ul className="space-y-1.5 text-sm text-navy">
            {inclusions.map((item) => <li key={item} className="flex items-start gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />{item}</li>)}
          </ul>
        </Section>
      )}

      <Section title={t('voucher.terms.conditions')}>
        <p className="text-sm text-navy">{t(isValue ? 'voucher.terms.value_note' : 'voucher.terms.offer_note', { business_name: business.name })}</p>
        <p className="mt-2 whitespace-pre-line text-sm text-navy">{conditions || t('voucher.terms.no_conditions')}</p>
      </Section>
    </>
  );
}
