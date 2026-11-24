'use client';

/**
 * A3.10/A3.11: the private, read-only Store Page preview. Renders the real Store Page parts (`components/place/*`) in their read-only
 * mode from the saved records only: the owner's own `GET /api/business/onboarding/store-preview`, never the public API. Nothing here can
 * buy, share, favourite, contact or review: there are no such controls, and the server refuses them regardless.
 *
 * Exactly four tabs (Overzicht / Cadeaus / Reviews / Menukaart). Reviews and Menu are labelled empty placeholders on purpose: this file
 * must never render a rating or the A4 menu.
 *
 * Seam for the blocked voucher artwork: `GiftArtwork` shows the Gift's real saved image for now.
 */
import { useEffect, useMemo, useRef } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowLeft, ChevronLeft, ClipboardList, ImageOff, Lock, Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { LanguageToggle } from '@/components/shared/LanguageToggle';
import { VoucherFill, isVoucherGift } from '@/components/shared/ValueVoucherVisual';
import { PlaceGallery } from '@/components/place/PlaceGallery';
import { PlaceInfoChips } from '@/components/place/PlaceInfoChips';
import { PlaceOverviewTab } from '@/components/place/PlaceOverviewTab';
import { PlaceTabs } from '@/components/place/PlaceTabs';
import { useStorePreview } from '@/hooks/useStorePreview';
import { dictionaries } from '@/lib/i18n';
import { giftAmountLabel, giftSummaryName } from '@/lib/giftSummary';
import { LocalizationContext } from '@/providers/LocalizationProvider';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { StorePreviewStatus } from './StorePreviewStatus';

const TAB_LABELS = [
  ['overview', 'a3.tabs.overview', 'Overview'],
  ['gifts', 'a3.tabs.gifts', 'Gifts'],
  ['reviews', 'a3.tabs.reviews', 'Reviews'],
  ['menu', 'a3.tabs.menu', 'Menu'],
];

function localized(nl, en, locale) {
  return (locale === 'nl' ? nl || en : en || nl) || null;
}

function GiftArtwork({ gift, businessName, locale, t }) {
  if (isVoucherGift(gift)) {
    return (
      <div className="relative aspect-3/2 w-full overflow-hidden bg-muted">
        <VoucherFill gift={gift} businessName={businessName} locale={locale} />
      </div>
    );
  }
  if (!gift.image_url) {
    return (
      <div className="flex aspect-3/2 w-full flex-col items-center justify-center gap-2 bg-muted/60 text-sm text-muted-foreground">
        <ImageOff className="size-6" aria-hidden="true" />
        {t('a3.preview.missingPhoto', 'No photo added yet')}
      </div>
    );
  }
  // `object-contain`: approved artwork is shown whole, never cropped to fit the box.
  // eslint-disable-next-line @next/next/no-img-element -- merchant-uploaded artwork
  return <img src={gift.image_url} alt="" className="aspect-3/2 w-full bg-muted object-contain" />;
}

/** Display-only: no link, no button. One Gift card shared by Overview and Gifts. */
function PreviewGiftCard({ gift, businessName, status, locale, t }) {
  const name = giftSummaryName(gift, locale);
  const isValue = gift.type === 'value';
  const amountCents = isValue ? gift.value_cents + (gift.is_flexible_value ? (gift.flexible_markup_cents ?? 0) : 0) : gift.price_cents;
  const amount = giftAmountLabel(amountCents, locale);
  return (
    <article className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm" data-testid="preview-gift-card" data-gift-id={gift.id}>
      <GiftArtwork gift={gift} businessName={businessName} locale={locale} t={t} />
      <div className="space-y-1 p-3.5">
        <div className="flex items-start justify-between gap-3">
          <h3 className="min-w-0 break-words text-base font-bold text-navy">{name}</h3>
          <p className="shrink-0 text-base font-bold text-navy">{gift.is_flexible_value ? `${t('gifts.create.preview.fromPrefix', 'From')} ${amount}` : amount}</p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">{isValue ? t('a3.preview.giftType.value', 'Value Gift') : t('a3.preview.giftType.offer', 'Offer Gift')}</p>
          <StorePreviewStatus status={status} />
        </div>
      </div>
    </article>
  );
}

function PlaceholderTab({ icon: Icon, heading, text, notice, t }) {
  return (
    <div className="space-y-3 rounded-2xl border-2 border-dashed border-border/70 bg-muted/20 px-5 py-9 text-center">
      <Icon className="mx-auto size-6 text-muted-foreground" aria-hidden="true" />
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('a3.preview.placeholder', 'Example content')}</p>
      <h2 className="text-lg font-bold text-navy">{heading}</h2>
      <p className="mx-auto max-w-sm text-sm text-muted-foreground">{text}</p>
      {notice && <p className="mx-auto max-w-sm text-sm text-muted-foreground">{notice}</p>}
    </div>
  );
}

function MissingFields({ place, placeT, t }) {
  const hasHours = place.opening_hours && Object.keys(place.opening_hours).length > 0;
  const rows = [
    !place.address && placeT('place.practical.address', 'Address'),
    !hasHours && placeT('place.practical.opening_hours', 'Opening hours'),
    !place.contact?.phone && !place.contact?.email && !place.website && placeT('place.practical.contact', 'Contact'),
  ].filter(Boolean);
  if (rows.length === 0) return null;
  return (
    <dl className="divide-y divide-border text-sm">
      {rows.map((label) => (
        <div key={label} className="flex items-center justify-between gap-3 py-2.5">
          <dt className="font-bold text-navy">{label}</dt>
          <dd className="text-muted-foreground">{t('a3.preview.missing', 'Not added yet')}</dd>
        </div>
      ))}
    </dl>
  );
}

function PreviewShell({ onExit, children }) {
  const { t, locale, setLocale, isSwitching } = useBusinessLocalization();
  const back = t('a3.preview.back', 'Back to onboarding');
  return (
    <div className="min-h-screen bg-background pb-[max(2rem,env(safe-area-inset-bottom))]" data-testid="store-preview">
      <div className="lg:mx-auto lg:max-w-6xl lg:px-8 lg:pt-4">
        <div className="flex items-center justify-between px-3 py-2 lg:px-0">
          <button type="button" onClick={onExit} aria-label={back} className="flex size-9 items-center justify-center rounded-full text-navy transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            <ChevronLeft className="size-6" aria-hidden="true" />
          </button>
          <Image src="/brand/localgifts-logo.svg" alt="LocalGifts" width={104} height={32} priority className="h-9 w-auto mix-blend-multiply" />
          <LanguageToggle locale={locale} setLocale={setLocale} isSwitching={isSwitching} />
        </div>
        {children}
      </div>
    </div>
  );
}

function CenteredState({ onExit, children }) {
  const { t } = useBusinessLocalization();
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-6 py-16 text-center">
      {children}
      <Button variant="outline" className="h-11 rounded-md font-bold" onClick={onExit}>{t('a3.preview.back', 'Back to onboarding')}</Button>
    </div>
  );
}

export function StorePreview({ activeTab, onTabChange, onExit, returnNotice = null }) {
  const router = useRouter();
  const { t, locale } = useBusinessLocalization();
  const { data, isLoading, isError, error, refetch, isFetching } = useStorePreview();
  const headingRef = useRef(null);

  // The reused Store Page parts read the customer dictionary, whose provider is not mounted under /business. This gives them the same
  // static strings in the business's own language.
  const placeLocalization = useMemo(() => ({
    locale,
    setLocale: () => {},
    isSwitching: false,
    t: (key, fallback) => dictionaries[locale]?.[key] ?? fallback,
  }), [locale]);

  const isLive = data?.onboarding_status === 'live';
  const publicPath = data?.public_path;
  useEffect(() => {
    if (isLive && publicPath) router.replace(publicPath);
  }, [isLive, publicPath, router]);

  const hasPreview = !!data?.business;
  useEffect(() => {
    if (hasPreview) headingRef.current?.focus({ preventScroll: true });
  }, [hasPreview]);

  if (isLoading || isLive) {
    return (
      <PreviewShell onExit={onExit}>
        <p className="sr-only" role="status">{t('a3.preview.loading', 'Loading preview…')}</p>
        <Skeleton className="h-44 w-full rounded-none sm:h-60" />
        <div className="space-y-3 px-4 py-5">
          <Skeleton className="h-6 w-2/3 max-w-xs" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
          <p className="pt-2 text-sm text-muted-foreground">{t('a3.preview.loading', 'Loading preview…')}</p>
        </div>
      </PreviewShell>
    );
  }

  if (isError && error?.response?.status === 409) {
    return (
      <PreviewShell onExit={onExit}>
        <CenteredState onExit={onExit}>
          <p className="text-sm font-medium text-navy" data-testid="store-preview-empty">{t('a3.preview.emptyGift', 'Create and save your first Gift first.')}</p>
        </CenteredState>
      </PreviewShell>
    );
  }

  if (isError || !hasPreview) {
    return (
      <PreviewShell onExit={onExit}>
        <CenteredState onExit={onExit}>
          <AlertCircle className="size-7 text-destructive" aria-hidden="true" />
          <p role="alert" className="text-sm font-medium text-navy" data-testid="store-preview-error">{t('a3.preview.error', 'Your Store Page preview could not be loaded. Please try again.')}</p>
          <Button className="h-11 rounded-md font-bold" disabled={isFetching} onClick={() => refetch()}>{t('a3.preview.retry', 'Try again')}</Button>
        </CenteredState>
      </PreviewShell>
    );
  }

  const { business: place, gifts, onboarding_status: status } = data;
  const description = localized(place.description_nl, place.description_en, locale);
  const mapLat = place.coordinates?.lat ?? place.coordinates?.[1];
  const mapLng = place.coordinates?.lng ?? place.coordinates?.[0];
  const tabLabels = Object.fromEntries(TAB_LABELS.map(([value, key, fallback]) => [value, t(key, fallback)]));
  const giftCards = (
    <div className="space-y-3 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0">
      {gifts.map((gift) => <PreviewGiftCard key={gift.id} gift={gift} businessName={place.name} status={status} locale={locale} t={t} />)}
    </div>
  );
  const giftsHeading = placeLocalization.t('place.overview.featured', 'Gifts from {name}').replace('{name}', place.name);
  const showHours = () => {
    onTabChange('overview');
    setTimeout(() => document.getElementById('place-opening-hours')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 350);
  };

  return (
    <LocalizationContext.Provider value={placeLocalization}>
      <PreviewShell onExit={onExit}>
        <div className="flex items-center justify-between gap-3 border-y border-amber-200/70 bg-amber-50/70 px-4 py-2 lg:rounded-xl lg:border" data-testid="store-preview-banner">
          <p className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-navy">
            <Lock className="size-3.5 shrink-0" aria-hidden="true" /> {t('a3.preview.banner', 'Preview · View only')}
          </p>
          <StorePreviewStatus status={status} className="shrink-0" />
        </div>

        <div className="lg:mt-4 lg:grid lg:grid-cols-[420px_1fr] lg:gap-10">
          <div className="lg:sticky lg:top-6 lg:self-start">
            <div className="relative h-44 w-full bg-muted sm:h-60 lg:h-[480px] lg:overflow-hidden lg:rounded-3xl lg:shadow-md">
              {place.images.length > 0 ? (
                <PlaceGallery images={place.images} name={place.name} />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-sm text-muted-foreground" data-testid="store-preview-no-photo">
                  <ImageOff className="size-8" aria-hidden="true" />
                  {t('a3.preview.missingPhoto', 'No photo added yet')}
                </div>
              )}
            </div>
          </div>

          <div className="min-w-0">
            <div className="space-y-2 px-4 pt-3 lg:space-y-3 lg:px-0 lg:pt-0">
              <p className="sr-only">{t('a3.preview.title', 'Your Store Page preview')}</p>
              <h1 ref={headingRef} tabIndex={-1} className="break-words text-[22px] font-extrabold leading-tight text-navy focus:outline-none lg:text-3xl">{place.name}</h1>
              <p className="text-[13.5px] leading-snug text-muted-foreground lg:text-[15px] lg:leading-relaxed">{description ?? t('a3.preview.missing', 'Not added yet')}</p>
              <PlaceInfoChips place={place} readOnly onShowHours={showHours} />
            </div>

            <div className="mt-3">
              <PlaceTabs active={activeTab} onChange={onTabChange} preview={{ labels: tabLabels, ariaLabel: t('a3.preview.title', 'Your Store Page preview') }} />
            </div>

            <div id="place-tabpanel" role="tabpanel" tabIndex={0} aria-labelledby={`place-tab-${activeTab}`} className="px-4 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary lg:px-0 lg:py-6" data-testid="store-preview-panel">
              <p className="sr-only">{t('a3.preview.readOnly', 'View only, editing disabled')}</p>
              {activeTab === 'overview' && (
                <PlaceOverviewTab
                  place={{ ...place, gifts }}
                  mapLat={mapLat}
                  mapLng={mapLng}
                  preview={{
                    gifts: (
                      <section className="space-y-3">
                        <h2 className="text-base font-extrabold text-navy lg:text-lg">{giftsHeading}</h2>
                        {giftCards}
                      </section>
                    ),
                    missing: <MissingFields place={place} placeT={placeLocalization.t} t={t} />,
                  }}
                />
              )}
              {activeTab === 'gifts' && (
                <section className="space-y-3">
                  <h2 className="text-base font-extrabold text-navy lg:text-lg">{giftsHeading}</h2>
                  {giftCards}
                </section>
              )}
              {activeTab === 'reviews' && <PlaceholderTab icon={Star} heading={t('a3.preview.reviews.heading', 'Reviews')} text={t('a3.preview.reviews.text', 'Customer reviews for your business will appear here.')} t={t} />}
              {activeTab === 'menu' && <PlaceholderTab icon={ClipboardList} heading={t('a3.preview.menu.heading', 'Menu')} text={t('a3.preview.menu.text', 'You can display your menu or price list here later.')} notice={t('a3.preview.menu.notice', 'Your menu or price list will appear here when available.')} t={t} />}

              <div className="mt-6 space-y-3">
                <div className="rounded-xl bg-muted/60 p-3 text-xs text-muted-foreground">
                  <p>{t('a3.preview.hint', 'This is a preview. Customers cannot view or buy your business or Gift yet.')}</p>
                  <p className="mt-1">{t('a3.preview.private', 'Only you can view this preview.')} {t('a3.preview.notLive', 'Your business and Gift are not visible to customers yet.')}</p>
                </div>
                {returnNotice && <p role="status" className="text-sm text-muted-foreground" data-testid="store-preview-return-notice">{returnNotice}</p>}
                <Button variant="outline" className="h-11 w-full gap-2 rounded-md border-primary/40 font-bold text-primary hover:bg-primary/5 hover:text-primary" onClick={onExit} data-testid="store-preview-back">
                  <ArrowLeft className="size-4" aria-hidden="true" /> {t('a3.preview.back', 'Back to onboarding')}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </PreviewShell>
    </LocalizationContext.Provider>
  );
}
