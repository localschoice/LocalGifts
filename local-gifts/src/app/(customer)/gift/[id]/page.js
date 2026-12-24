'use client';

/**
 * gift.offer / gift.value (spec §3, screens 002/003; mocks
 * 002_02_Gift_Detail_Offer.png / 003_03_Gift_Detail_Value.png) — TASK 23
 * Part G. ONE route, both type variants rendered conditionally by the real
 * `gift.type` — matches customerRoutes.js's own consolidation note.
 *
 * VALUE RULE (spec's own emphasis): this page never shows a
 * partial-redemption toggle and never splits "credit value" / "selling
 * price" into separate inputs — read-only display only, price_cents IS
 * value_cents for a Value gift (spec §6: "selling price = credit value in
 * 1.0"), shown once, not twice.
 *
 * Direct user UI feedback addressed here: sticky PageHeader (was a
 * floating-over-image back button that scrolled out of reach); a real
 * desktop layout (image | content two-column at lg:, was a fixed
 * max-w-md mobile strip stranded in empty space on a wide screen); no
 * emoji in the CTA; terms shown as an expandable row.
 *
 * UXUI pack visual pass (Gift Detail "Offer and Value variants" mock) —
 * phone: logo header with red save/share icons, a badge pill + "1/n"
 * counter on the photo, big title, "business · city", rating + distance, a
 * plain description, then EITHER the pink "What's included" panel (Offer)
 * OR the amount chips + "freely spendable" panel (flexible Value), a list
 * of icon info rows, and a sticky bottom bar with the price on the left and
 * "Give as a gift" on the right. The mock's bar has no "For myself" action,
 * but that's a real second checkout path (spec §5), so it stays as a
 * secondary button at the end of the content. Every string now goes through
 * `t()` (this page was English-only before).
 *
 * Disclosed gaps vs. the mock: the business logo beside the title and a
 * "reservation recommended" row — no such data exists on a Gift/location in
 * this schema, so neither is shown rather than invented.
 *
 * Gift Page refinement V2 (client pack 25 Nov 2026) — final order: header (share only) → photos + type → business · city → name → t.w.v.
 * (only a verified value HIGHER than the price, lib/worthValue.js) → description → price block (price, person count, type and the ONE Like)
 * → redemption + validity chips → four independent blocks in the Store Page card style, all closed by default (Waar te gebruiken / Dit
 * krijg je / Alle voorwaarden / Menu & Prijzen, components/shared/InfoPanel.jsx) → "Bekijk [zaak]" link card → the two purchase actions →
 * Gift service + total. Opening a block only adds its body; nothing else changes size. Every line comes from the Gift's own saved data:
 * modes (usage_options, else the business-wide setting), reservation + person count (the Gift Maker's "For N people. Reservation
 * required." line, lib/offerDetails.js), ordered inclusions, validity, redemption rule, saved extra terms, and the Store Page menu photos.
 *
 * Gift page refinement (client brief 30 Nov 2026): smaller photo arrows + counter; the Like sits beside the title; no pink price / amount
 * panel and no repeated type label (the type badge stays on the photo); "Choose an amount" without a price range, compact amount buttons
 * (light pink + red outline + check when selected); redemption + validity on one line; the information blocks as one flat section with
 * small red icons and subtle dividers (only "Where to use" keeps its subtitle, the enabled modes); a lighter sticky bar with the two
 * actions side by side, a short ownership line under each and "Total to pay" with "Including €x Gift service" under the label. The page
 * reserves exactly the bar's measured height at the bottom, so the bar never covers content.
 *
 * #1 (client brief 1 Dec 2026): block order Dit krijg je / Waar te gebruiken / Alle voorwaarden / Menu & Prijzen; "Dit krijg je" is built
 * from the Gift's existing content, so it shows for Choice and Surprise Gifts (see includedFacts).
 */
import { SavedForBanner } from '@/components/favorites/SavedForBanner';
import { PhotoViewer } from '@/components/shared/PhotoViewer';
import { GiftVideoSlide } from '@/components/gift/GiftVideoSlide';
import { isVoucherGift, VoucherFill } from '@/components/shared/ValueVoucherVisual';
import { useEffect, useRef, useState } from 'react';
import { useRouter, useParams, useSearchParams } from 'next/navigation';
import { splitConditions } from '@/components/shared/ConditionList';
import Link from 'next/link';
import Image from 'next/image';
import { useQuery } from '@tanstack/react-query';
import {
  Share2, Calendar, CheckCircle2, Store, Home, ChevronRight, ChevronLeft,
  ImageOff, Check, AlertCircle, Info, Gift, CreditCard, ShieldCheck, Loader2, MapPin, ShoppingBag, Truck, Utensils,
} from 'lucide-react';
import { lgCustomerApi } from '@/services/customerApi';
import { useDiscoverStore } from '@/stores/discoverStore';
import { GiftPageSaveIcons } from '@/components/wishlist/GiftPageSaveIcons';
import { GiftDeliveryCheck } from '@/components/gift/GiftDeliveryCheck';
import { useLocalization } from '@/providers/LocalizationProvider';
import { PageHeader } from '@/components/customer/PageHeader';
import { GiftCard } from '@/components/discover/GiftCard';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/shared/ErrorState';
import { formatEuro } from '@/lib/formatCustomer';
import { resolveGiftImageUrl } from '@/lib/giftVoucherImages';
import { validAmountsCents, resolveAmountCents } from '@/lib/giftAmounts';
import { MIN_GIFT_VALIDITY_DAYS } from '@/lib/constants/gifts';
import { useTrackOnce } from '@/lib/tracking';
import { useGive3Store } from '@/stores/give3Store';
import { GiveMatchWhy } from '@/components/give3/Give3ResultCard';
import { GIFT_SERVICE_FEE_CENTS } from '@/lib/constants/purchaseFlow';
import { InfoPanel, InfoLinkCard } from '@/components/shared/InfoPanel';
import { GiftMenuCarousel, useGiftMenuPhotos } from '@/components/gift/GiftMenuCarousel';
import { parseOfferConditions, reservationStatus } from '@/lib/offerDetails';
import { giftWorthCents } from '@/lib/worthValue';
import { UsageGuide } from '@/components/usage/UsageGuide';
import { usageCopy } from '@/lib/i18n/usage';
import { useWorld } from '@/hooks/useWorld';
import { KidsGiftActions } from '@/components/kids/KidsGiftActions';
import { KidsGiftFacts } from '@/components/kids/KidsGiftFacts';
import { KidsRelatedGifts } from '@/components/kids/KidsRelatedGifts';
import { KidsNotFound } from '@/components/kids/KidsNotFound';
import { useChildMode } from '@/hooks/useChildMode';

// Gift Page V2: the four usage modes in their fixed order, each with its line icon.
const USAGE_ORDER = ['on_site', 'pickup', 'delivery', 'at_home'];
const MODE_ICONS = { on_site: Store, pickup: ShoppingBag, delivery: Truck, at_home: Home };

function useGiftDetail(id, preview = false) {
  const referencePoint = useDiscoverStore((s) => s.referencePoint);
  return useQuery({
    queryKey: ['gift-detail', id, referencePoint?.lat, referencePoint?.lng, preview],
    queryFn: () =>
      lgCustomerApi
        // `preview` = the owning business looking at its own unpublished Gift (Review #16): the
        // backend only honours it for a signed-in member of that business.
        .giftDetail(id, { lat: referencePoint?.lat, lng: referencePoint?.lng, allow_unavailable: 1, ...(preview ? { preview: 1 } : {}) })
        .then((res) => res.data),
    enabled: !!id,
  });
}

function useAlternativeGifts(enabled) {
  return useQuery({
    queryKey: ['alternative-gifts'],
    queryFn: () => lgCustomerApi.gifts({ limit: 4 }).then((res) => res.data?.gifts || []),
    enabled,
    staleTime: 60_000,
  });
}

/**
 * UXUI pack §5 — the mock's swipeable multi-photo gallery with a "1/8"
 * counter (migration 172's new `gifts.images` array). Falls back to the
 * existing single-image behavior (`resolveGiftImageUrl`, which also
 * covers the Value-gift auto-picked voucher artwork) whenever a gift has
 * 0-1 real images — the counter/nav controls only render once there's
 * actually more than one photo to page through.
 */
// Client 15 Dec 2026: a Value Gift has no photos of its own. After the voucher card it shows the business cover (the Store Page's
// first photo); with no cover only the standard voucher card shows.
function valueGiftPhotos(gift) {
  const cover = gift?.location?.images?.[0];
  return cover ? [cover] : [];
}

function GiftImageGallery({ images, fallbackUrl, alt, voucherGift, labels, video }) {
  const [index, setIndex] = useState(0);
  const [viewer, setViewer] = useState(false); // Addendum 16 Nov (3): tap a photo for the large viewer
  // Gift Page V2 ("preserve photo order, swipe and full-screen viewing"): a horizontal swipe pages the photos; the tap that ends a swipe
  // does not open the viewer.
  const touch = useRef(null);
  const swiped = useRef(false);
  // Review #3 — a fixed-amount Value Gift always leads with its premium
  // rendered voucher card; any extra merchant photos follow it.
  const photos = images?.length ? images : voucherGift ? [] : fallbackUrl ? [fallbackUrl] : [];
  // #9 (1 Dec 2026): the Gift's optional business video is the last gallery item, with a play icon.
  const gallery = [...(voucherGift ? [null, ...photos] : photos), ...(video?.url ? [{ video }] : [])];

  if (!gallery.length) {
    return (
      <div className="flex h-full flex-col gap-2 items-center justify-center text-muted-foreground/50">
        <ImageOff className="size-12" />
      </div>
    );
  }

  const hasMultiple = gallery.length > 1;
  const current = gallery[Math.min(index, gallery.length - 1)];
  const step = (d) => setIndex((i) => (i + d + gallery.length) % gallery.length);
  const onTouchStart = (e) => { swiped.current = false; touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; };
  const onTouchEnd = (e) => {
    const start = touch.current; touch.current = null;
    if (!start || !hasMultiple) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return;
    swiped.current = true;
    step(dx < 0 ? 1 : -1);
  };

  return (
    <div className="absolute inset-0 touch-pan-y" data-gallery onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      {current === null ? (
        <VoucherFill gift={voucherGift} businessName={voucherGift.location?.name} />
      ) : current?.video ? (
        <GiftVideoSlide video={current.video} />
      ) : (
        <button type="button" onClick={() => { if (swiped.current) { swiped.current = false; return; } setViewer(true); }} aria-label={labels?.open ?? 'View photo'} className="absolute inset-0 cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary" data-testid="gift-photo-open">
          <Image src={current} alt={alt} fill sizes="(min-width: 1024px) 500px, 100vw" className="object-cover transition-transform duration-500 group-hover:scale-105" unoptimized priority />
        </button>
      )}
      {viewer && photos.length > 0 && (
        <PhotoViewer photos={photos} startIndex={Math.max(0, photos.indexOf(current))} alt={alt} onClose={() => setViewer(false)} labels={labels} />
      )}
      {hasMultiple && (
        <>
          <button
            type="button"
            onClick={() => step(-1)}
            aria-label={labels?.prev ?? 'Previous photo'}
            className="absolute left-2 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-sm transition-colors hover:bg-black/55 before:absolute before:-inset-2.5 before:content-['']"
            data-testid="gift-photo-prev"
          >
            <ChevronLeft className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => step(1)}
            aria-label={labels?.next ?? 'Next photo'}
            className="absolute right-2 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-sm transition-colors hover:bg-black/55 before:absolute before:-inset-2.5 before:content-['']"
            data-testid="gift-photo-next"
          >
            <ChevronRight className="size-3.5" />
          </button>
          <span className="absolute bottom-2 right-2 rounded-full bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold leading-tight text-white backdrop-blur-sm" data-testid="gift-photo-counter">
            {index + 1}/{gallery.length}
          </span>
        </>
      )}
    </div>
  );
}

/** "Alle voorwaarden" body: validity, redemption rule, reservation and the business's own saved terms. Nothing here is invented: every line
 * comes from the Gift's own data (13 Nov master §06 + Gift Page V2). The Admin's Give classification (Met wie?, Sfeer, ...) is not a term and
 * is not shown here (brief: "All terms = validity, redemption rules, reservation requirements, saved terms"). */
function TermsBody({ lines, conditions }) {
  return (
    <div className="space-y-2 text-[13px] leading-relaxed text-navy/80">
      {/* Gift Page V2 mockup: every term (validity, redemption, reservation and the business's own extra terms) with the red check */}
      <ul className="space-y-1" data-testid="gift-terms-lines">
        {[...lines, ...(conditions ? splitConditions(conditions) : [])].map((l, i) => (
          <li key={`${i}-${l}`} className="flex items-start gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" /><span>{l}</span></li>
        ))}
      </ul>
    </div>
  );
}

// One place that decides whether a Gift can be bought right now. Pure (no hooks), so it can be
// evaluated safely for a gift that hasn't loaded yet.
function getAvailability(gift) {
  if (!gift) return { isExpired: false, isSoldOut: false, isInactive: false, isUnavailable: false };
  const isExpired = Boolean(gift.end_date && new Date(gift.end_date) < new Date());
  const isSoldOut = Boolean(gift.quantity_limit != null && gift.quantity_sold >= gift.quantity_limit);
  const isInactive = Boolean(gift.status !== undefined && gift.status !== 'published') || gift.location?.active === false;
  return { isExpired, isSoldOut, isInactive, isUnavailable: gift.is_available === false || isExpired || isSoldOut || isInactive };
}

/**
 * Universal Purchase Flow (client brief 23 Nov 2026, mock 01): the two purchase options side by side, each with its ownership explanation.
 * Left "Zelf ontvangen" (white, red border) = the buyer keeps and manages the Gift; right "Cadeau versturen" (solid red) = the recipient
 * owns it. Checkout brief 02 (30 Nov 2026): no popup; Zelf ontvangen goes straight to checkout (Step 3), where a Gift Reveal can be added. Both are unusable until a Value Gift has a valid
 * amount; while the checkout opens both lock so a double tap never starts two checkouts.
 */
function CtaPair({ t, disabled, unavailableLabel, going, onGo, withHints = false, selfHref = null, giveHref = null, onDisabledTap = null }) {
  if (unavailableLabel) {
    return <Button disabled className="h-13 w-full rounded-2xl text-base font-bold opacity-50" data-testid="gift-cta-unavailable">{unavailableLabel}</Button>;
  }
  const locked = disabled || !!going;
  // Labels wrap instead of being cut off ("Cadeau verstu…" at 320 px); short phones (<= 700 px high) get a lower button and smaller hints so
  // the fixed bar keeps all its content (both actions, both ownership lines, Gift service + total) without covering half the screen.
  // 30 Nov 2026: a lower, flatter button (no drop shadow) and one short ownership line each.
  const base = 'relative flex min-h-12 w-full min-w-0 items-center justify-center gap-1.5 rounded-xl px-2 py-1 text-[14px] font-bold leading-tight transition-colors duration-200 min-[360px]:text-[15px] [@media(max-height:700px)]:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';
  // Gift Page V2: a Gift that only waits for the delivery postcode stays tappable, to open "Waar te gebruiken" where the check now lives.
  const off = `${onDisabledTap ? '' : 'pointer-events-none '}border-transparent bg-muted text-muted-foreground`;
  const item = (kind, label, on, hint, href) => (
    <div className="min-w-0 flex-1">
      <button
        type="button"
        aria-disabled={locked}
        onClick={(e) => { if (locked) { e.preventDefault(); if (disabled && !going && onDisabledTap) onDisabledTap(); return; } onGo(kind, e); }}
        className={`${base} ${disabled ? off : on} ${going && going !== kind ? 'opacity-60' : ''}`}
        data-testid={`gift-cta-${kind}`}
        data-checkout-href={href ?? undefined}
      >
        {going === kind && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
        <span className="min-w-0 text-center">{label}</span>
      </button>
      {withHints && (
        <p className="mt-1 px-0.5 text-center text-[11px] leading-snug text-navy/80 min-[360px]:text-xs [@media(max-height:700px)]:text-[10px] [@media(max-height:700px)]:leading-tight" data-testid={`gift-cta-${kind}-hint`}>
          {hint}
        </p>
      )}
    </div>
  );
  return (
    <div className="flex items-start gap-2.5" aria-busy={!!going}>
      {item('self', t('gp.cta.self', 'Receive yourself'), 'border-2 border-primary bg-background text-primary hover:bg-accent/50', t('gp.cta.self_hint', 'You manage the Gift.'), selfHref)}
      {item('give', t('gp.cta.send', 'Send a Gift'), 'border-2 border-primary bg-primary text-primary-foreground hover:bg-primary/90', t('gp.cta.send_hint', 'The recipient manages the Gift.'), giveHref)}
    </div>
  );
}

/** The mandatory Gift Service disclosed before checkout (brief correction 01: "disclose €1.99 and show €101.99 payable before video").
 * 30 Nov 2026: "Total to pay" leads, the Gift service sits in smaller text under the label; both amounts come from the Gift's price and
 * the shared fee constant (never example values). */
function ServiceTotal({ t, priceCents, idSuffix }) {
  const [infoOpen, setInfoOpen] = useState(false);
  const infoRef = useRef(null);
  // The ⓘ popover closes on Escape and on a tap / click outside it.
  useEffect(() => {
    if (!infoOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') { setInfoOpen(false); infoRef.current?.querySelector('button')?.focus(); } };
    const onDown = (e) => { if (!infoRef.current?.contains(e.target)) setInfoOpen(false); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onDown); };
  }, [infoOpen]);
  if (priceCents == null) return null;
  const [before, after = ''] = t('gp.total_incl', 'Including {fee} Gift service').split('{fee}');
  const popId = `gift-service-info-${idSuffix}`;
  return (
    <div className="flex items-center justify-between gap-3 px-1" data-testid="gift-service-total">
      <div className="min-w-0">
        <p className="text-[15px] font-bold leading-snug text-navy [@media(max-height:700px)]:text-[14px]" data-testid="gift-total-label">{t('gp.total', 'Total to pay')}</p>
        <div ref={infoRef} className="relative flex items-center gap-1">
          <p className="text-xs leading-snug text-muted-foreground [@media(max-height:700px)]:text-[11px]" data-testid="gift-service-line">{before}<span data-testid="gift-service-fee">{formatEuro(GIFT_SERVICE_FEE_CENTS)}</span>{after}</p>
          <button
            type="button"
            onClick={() => setInfoOpen((o) => !o)}
            aria-expanded={infoOpen}
            aria-controls={popId}
            aria-label={t('gp.service_info.label', 'What is the Gift service?')}
            className="relative flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary before:absolute before:-inset-2.5 before:content-['']"
            data-testid="gift-service-info"
          >
            <Info className="size-4" aria-hidden="true" />
          </button>
          {infoOpen && (
            <div id={popId} role="tooltip" className="absolute bottom-full left-0 z-30 mb-2 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-popover p-3 text-xs leading-snug text-popover-foreground shadow-lg" data-testid="gift-service-info-pop">
              {t('gp.service_info.text', 'The Gift service covers the digital delivery of your Gift, the Gift Reveal and secure online payment.')}
            </div>
          )}
        </div>
      </div>
      <p className="shrink-0 text-2xl font-extrabold leading-none text-primary [@media(max-height:700px)]:text-xl" data-testid="gift-total-to-pay">{formatEuro(priceCents + GIFT_SERVICE_FEE_CENTS)}</p>
    </div>
  );
}

export default function GiftDetailPage() {
  // TASK 25 fix: this Next.js version made the `params` PROP a Promise —
  // reading `params.id` directly (the old pattern every page.js in this
  // app was built with) now warns/fails, per AGENTS.md's own "not the
  // Next.js you know" notice. `useParams()` is the documented CLIENT
  // COMPONENT hook (node_modules/next/dist/docs/.../use-params.md) — every
  // page here is already `'use client'`, so this is the correct fix, not
  // `React.use(params)` (which would still need the prop threaded through).
  const { id } = useParams();
  // #67: opened from a Give result -> the same verified explanation as on that card (never recalculated here).
  const giveMatch = useGive3Store((s) => (s.selectedGiftId === id ? s.selectedMatch : null));
  const router = useRouter();
  const { t, locale } = useLocalization();
  // LocalGifts for Kids (brief P06): the same page in the Kids world. The server already limits it to Kids-approved Gifts (404
  // otherwise); here the Kids actions replace the purchase pair, verified age / supervision and related Kids Gifts are added, and the
  // menu, contact / booking links, share and the personal "saved for" banner are left out. Prices and terms stay visible (phase 1 is
  // used with an adult).
  const { kids, href } = useWorld();
  // Kids phase 2 (brief P06 proposal): in child mode the price and amounts are not shown, to keep purchase pressure low; the adult sees
  // them in full after the parent gate on the regular Gift page.
  const { active: childMode } = useChildMode();
  const hidePrice = kids && childMode;
  const searchParams = useSearchParams();
  const wantsPreview = searchParams.get('preview') === '1';
  const amountParam = searchParams.get('amount');
  const { data: gift, isLoading, error } = useGiftDetail(id, wantsPreview);
  // UXUI pack §5/§6 — a flexible Value gift's customer-chosen tile; lives
  // here (not inside the gallery component) since both the price display
  // AND the two CTA buttons need it. `Touched` only gates the inline
  // error message (never silently redirects without a selection).
  // Review #38 - every Value Gift opens with an amount preselected: the one clicked/advertised on the card (?amount=,
  // only honoured when valid for this Gift), else its default. `pickedAmountCents` is the customer's own change.
  const [pickedAmountCents, setPickedAmountCents] = useState(null);
  const [selectedAmountTouched, setSelectedAmountTouched] = useState(false);
  const [deliveryPc4, setDeliveryPc4] = useState(null); // Home Delivery: the server-confirmed PC4 inside the delivery area
  // 26 Oct review (item 6): "Who is this Gift for?" is chosen on the detail page; one "Choose this Gift" button then goes on to checkout.
  // UI-C03 (16 Nov): two direct actions in the sticky bar; `going` locks both while the first tap navigates (no duplicate orders).
  const [going, setGoing] = useState(null);
  // Gift Page V2: the four information blocks, all closed by default, each opens on its own (several may be open).
  const [openPanels, setOpenPanels] = useState(() => new Set());
  // Usage Selection Addendum: the method a buyer explores in "Waar te gebruiken" (screen state only, never stored or sent).
  const [usageMethod, setUsageMethod] = useState(null);
  const togglePanel = (key) => setOpenPanels((prev) => { const next = new Set(prev); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  // 30 Nov 2026: the page reserves exactly the sticky bar's height (+ a small gap), so the bar never covers the last content.
  const barRef = useRef(null);
  const [barHeight, setBarHeight] = useState(null);
  const hasGift = !!gift;
  useEffect(() => {
    const el = barRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setBarHeight(el.getBoundingClientRect().height));
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasGift]);

  // Hooks must run on every render, so this sits above the loading/error/not-found early returns
  // below (it used to be called after them, which crashed the page with "Rendered more hooks
  // than during the previous render" the moment the Gift finished loading).
  const availability = getAvailability(gift);
  const { data: fallbackAlts } = useAlternativeGifts(
    Boolean(availability.isUnavailable && (!gift?.equivalent_alternatives || gift.equivalent_alternatives.length === 0))
  );
  // Gift Page V2 "Menu & Prijzen": the Store Page's public menu photos, the Gift's reference first (hidden when there are none).
  const { photos: menuPhotos } = useGiftMenuPhotos(kids ? null : gift?.location?.id, gift?.menu_photo_id ?? null);
  useTrackOnce('gift_detail_viewed', { gift_id: gift?.id, gift_type: gift?.type, value_cents: gift?.price_cents, location_id: gift?.location_id }, !!gift && !wantsPreview); // tracking option B (+ Meta ViewContent)

  if (isLoading) {
    return (
      <div className="bg-background pb-24 lg:pb-12">
        <PageHeader onBack={() => router.back()} />
        <div className="mx-auto w-full max-w-6xl lg:grid lg:grid-cols-[1fr_480px] lg:gap-12 lg:px-8 lg:py-8">
          <div className="lg:sticky lg:top-24 lg:self-start">
            <Skeleton className="aspect-video w-full rounded-none lg:aspect-square lg:rounded-3xl" />
          </div>
          <div className="space-y-8 p-5 lg:p-0">
            <div className="space-y-4 pb-2">
              <Skeleton className="h-8 w-3/4 max-w-[300px]" />
              <Skeleton className="h-5 w-1/3 max-w-[150px]" />
            </div>
            <div className="space-y-3">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
            </div>
            <Skeleton className="h-24 rounded-2xl" />
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    if (kids && (error?.status === 404 || error?.response?.status === 404)) return <KidsNotFound testId="kids-gift-not-found" />;
    if (error?.status === 404 || error?.response?.status === 404) {
      return (
        <div className="flex min-h-[50vh] flex-col items-center justify-center gap-2 p-6 text-center">
          <p className="text-sm font-medium">{t('gift.detail.not_found', 'Gift not found')}</p>
          <p className="text-sm text-muted-foreground">{t('gift.detail.not_found_sub', 'It may no longer be available.')}</p>
          <Link href="/discover" className="text-sm text-primary underline">{t('gift.detail.back_to_discover', 'Back to Discover')}</Link>
        </div>
      );
    }
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center">
        <ErrorState title={t('gift.detail.load_error', 'Could not load Gift details')} />
        <Link href={href('/discover')} className="mt-4 text-sm text-primary underline">{t('gift.detail.back_to_discover', 'Back to Discover')}</Link>
      </div>
    );
  }

  if (!gift) {
    return null;
  }

  const isOffer = gift.type === 'offer';
  const title = gift.title_en || gift.title_nl;
  // Review #51 - the Gift's own description, in the shown language (falls back to the other language if only one was written).
  const description = (locale === 'nl' ? (gift.description_nl || gift.description_en) : (gift.description_en || gift.description_nl))?.trim() || null;
  const displayImageUrl = resolveGiftImageUrl(gift);
  const inclusions = Array.isArray(gift.inclusions) ? gift.inclusions : [];
  const placeName = gift.location?.name;
  const cityName = gift.location?.city?.name;

  // W03: what a buyer really gets, computeGiftExpiry's rule: at least 24 months, whatever an older Gift still stores. `end_date` closes the
  // sale of a Gift and says nothing about how long a bought one stays valid, so it no longer shows as a validity date.
  const validDays = Math.max(gift.validity_days ?? 0, MIN_GIFT_VALIDITY_DAYS);

  // UXUI pack §5/§6 — a flexible Value gift (migration 172) has no single
  // charged amount until the customer picks one here; `gift.price_cents`
  // is only ever the lowest tier, for the "From €X" catalog-style display.
  const isFlexible = !isOffer && gift.is_flexible_value;
  const amountOptions = validAmountsCents(gift);
  const selectedAmountCents = isOffer ? null : (pickedAmountCents != null && amountOptions.includes(pickedAmountCents) ? pickedAmountCents : resolveAmountCents(gift, amountParam));
  const setSelectedAmountCents = setPickedAmountCents;
  // Direct project-owner redesign — a flexible gift's real PRICE (what the
  // customer pays) is the tile's face value PLUS this per-tier markup
  // ("write 5, €25 sells for €30" — the merchant's own wizard input);
  // never baked into `price_cents`/`value_cents` server-side (those stay
  // the pure lowest-tier CREDIT value) — added live here instead, same
  // single source of truth resolveGiftChargeAmountCents (backend) uses.
  const markupCents = gift.flexible_markup_cents ?? 0;
  // Client decision 11 Nov: the selected amount determines the voucher artwork - a multi-amount Gift shows the card of the chosen amount
  // (its colour and value), not the generic "Flexibel" card. The old Flexible Voucher without enabled amounts keeps its own card.
  const voucherVisualGift = isFlexible && selectedAmountCents && gift.enabled_value_cents?.length
    ? { ...gift, is_flexible_value: false, value_cents: selectedAmountCents }
    : gift;
  const showAmountError = selectedAmountTouched && isFlexible && !selectedAmountCents;
  const homeDelivery = gift.type === 'offer' ? gift.home_delivery ?? null : null;
  const checkoutParams = new URLSearchParams();
  if (isFlexible && selectedAmountCents) checkoutParams.set('amount', String(selectedAmountCents));
  if (homeDelivery && deliveryPc4) checkoutParams.set('pc4', deliveryPc4);
  const checkoutQuery = checkoutParams.toString() ? `?${checkoutParams.toString()}` : '';

  const { isExpired, isSoldOut, isUnavailable } = availability;

  const rawAlternatives = (gift.equivalent_alternatives && gift.equivalent_alternatives.length > 0)
    ? gift.equivalent_alternatives
    : (fallbackAlts || []);
  const alternatives = rawAlternatives.filter((g) => g.id !== gift.id);

  const ctaDisabled = isUnavailable || (isFlexible && !selectedAmountCents) || (!!homeDelivery && !deliveryPc4);

  // Review 16 Oct #38: a Value Voucher shows ALL the business's vouchers as amount buttons (10 / 25 / 50 / 100 credit). The button
  // shows the CREDIT the recipient gets (`value_cents`); when the voucher is sold for less than its credit (EUR 50 credit for EUR 45)
  // the price is the caption. Tapping another button opens that voucher, so price, checkout and My Gifts always follow the amount chosen.
  const creditCents = !isOffer && !isFlexible ? (gift.value_cents ?? gift.price_cents) : null;
  const voucherButtons = !isOffer && !isFlexible
    ? (gift.sibling_vouchers?.length ? gift.sibling_vouchers : [{ id: gift.id, value_cents: creditCents, price_cents: gift.price_cents }])
    : null;

  // What the customer pays, for the bar / desktop pill.
  const priceCents = isFlexible
    ? (selectedAmountCents ? selectedAmountCents + markupCents : null)
    : gift.price_cents;
  function handleCtaClick(e) {
    if (isUnavailable) {
      e.preventDefault();
      return;
    }
    if (isFlexible && !selectedAmountCents) {
      e.preventDefault();
      setSelectedAmountTouched(true);
    }
  }

  // ---- ONE MASTER 13 Nov 2026 §06 (A2): the approved compact hierarchy - badge over a compact hero, business · city, title +
  // one line, price or amount selector, three fact tiles, "Dit krijg je" (Offer), "Hoe wil je deze Gift gebruiken?", closed
  // "Alle voorwaarden", "Bekijk [business]", fixed red "Kies deze Gift". Every fact below is derived from this Gift's own data.
  const creditSelected = isFlexible ? selectedAmountCents : creditCents;
  const localTitle = (locale === 'nl' ? (gift.title_nl || gift.title_en) : (gift.title_en || gift.title_nl)) || title;
  const heading = isOffer ? localTitle : t('gift.a2.value_title', 'Gift Credit');
  const subline = isOffer ? description : t('gift.a2.value_desc', 'To spend anywhere in the shop.');
  const noAmounts = isFlexible && amountOptions.length === 0;
  const amountChips = !isOffer
    ? (isFlexible
      ? amountOptions.map((cents) => ({ key: cents, cents, selected: selectedAmountCents === cents, onSelect: () => {
        setSelectedAmountCents(cents); setSelectedAmountTouched(false);
        // keep the choice in the URL so back navigation and a refresh return to the same amount
        router.replace(href(`/gift/${gift.id}?amount=${cents}${wantsPreview ? '&preview=1' : ''}`), { scroll: false });
      } }))
      : (voucherButtons ?? []).map((v) => ({ key: v.id, cents: v.value_cents, selected: v.id === gift.id, onSelect: () => { if (v.id !== gift.id) router.replace(href(`/gift/${v.id}`), { scroll: false }); } })))
    : [];
  // Validity: at least 24 calendar months (computeGiftExpiry). Shown as "2 jaar geldig", never as a day count.
  const validMonths = Math.round(validDays / 30.44);
  const period = validMonths % 12 === 0
    ? t('gift.a2.period_years', '{n} years').replace('{n}', validMonths / 12)
    : t('gift.a2.period_months', '{n} months').replace('{n}', validMonths);
  // Answer 16 (19 Nov 2026) + #34 / #40 (24 Nov 2026) + Gift Page V2 (25 Nov 2026): "Waar te gebruiken" shows only the modes saved for this
  // Gift (usage_options). A Gift without its own choice inherits the business's Business Preferences fulfilment options
  // (business_usage_options, the same source as the Store Page), and only without those the old business-wide setting
  // (locations.service_location; nothing set = in the business). A Gift on sale with Home Delivery always includes Delivery: checkout refuses
  // it without a postcode in the area (assertPurchasePc4), and the postcode check (GiftDeliveryCheck) lives in this block.
  const serviceLocation = Array.isArray(gift.location?.service_location) ? gift.location.service_location : [];
  const giftUsage = Array.isArray(gift.usage_options) && gift.usage_options.length ? gift.usage_options : null;
  const businessUsage = Array.isArray(gift.business_usage_options) && gift.business_usage_options.length ? gift.business_usage_options : null;
  const inherited = businessUsage ?? [
    ...(!serviceLocation.length || serviceLocation.includes('at_business') ? ['on_site'] : []),
    ...(serviceLocation.includes('at_home') ? ['at_home'] : []),
  ];
  const modeSet = new Set([...(giftUsage ?? inherited), ...(homeDelivery ? ['delivery'] : [])]);
  const modes = USAGE_ORDER.filter((m) => modeSet.has(m));
  if (!modes.length) modes.push('on_site'); // an unknown business-wide value: the usual redemption at the business
  const modeLabel = (k) => t(`gp.mode.${k}`, { on_site: 'In store', pickup: 'Pickup', delivery: 'Delivery', at_home: 'At home' }[k] ?? k);
  // Person count and reservation: the Gift Maker's own "For N people. Reservation required." line (lib/offerDetails.js); the rest of that
  // text is the business's saved extra terms. Never inferred from anything else.
  const localConditions = locale === 'nl' ? (gift.offer_conditions_nl || gift.offer_conditions_en) : (gift.offer_conditions_en || gift.offer_conditions_nl);
  const parsedConditions = parseOfferConditions(localConditions);
  const otherParsed = parseOfferConditions(locale === 'nl' ? gift.offer_conditions_en : gift.offer_conditions_nl);
  const peopleCount = isOffer ? (parsedConditions.peopleCount ?? otherParsed.peopleCount) : null;
  // Reservation: "required" when the Maker line or the saved terms (either language) say so; "none" only when the Maker line explicitly says
  // No; otherwise unknown and no reservation line at all (never invented).
  const reservation = reservationStatus(gift.offer_conditions_nl, gift.offer_conditions_en);
  const reservationRequired = reservation.status === 'required';
  const extraTerms = parsedConditions.restText?.trim() || null;
  const reservationLabel = reservation.status === 'required' ? t('gp.reservation.required', 'Reservation required')
    : reservation.status === 'none' ? t('gp.reservation.none', 'No reservation required') : null;
  // Gebruik & Contact V2.6: a Gift with its own contact rules shows the rule per tile (Reserveren verplicht / Vooraf contact aanbevolen);
  // without them (legacy) the saved reservation terms as before. The tiles are the method selector of the guide below them.
  const usageGuide = gift.usage_guide ?? null;
  const hasRules = !!usageGuide?.contact_rules;
  const usageT = usageCopy(locale);
  // The contact / reservation rule of In de zaak and Afhalen is shown once, in the guide below the tiles (not repeated on the tile).
  const modeDetail = (k) => (k === 'delivery' && homeDelivery ? t('gp.delivery.area', 'Within the delivery area') : null);
  const selectedMode = modes.includes(usageMethod) ? usageMethod : modes[0];
  const worthCents = giftWorthCents(gift);
  const quickFacts = [
    isOffer ? { key: 'redeem', icon: CheckCircle2, label: t('gift.a2.fact_once', 'Use once') } : { key: 'redeem', icon: CheckCircle2, label: t('gift.a2.fact_parts', 'Spend in parts') },
    { key: 'valid', icon: Calendar, label: t('gift.a2.fact_valid', 'Valid {period}').replace('{period}', period) },
  ];
  // "Dit krijg je" (#1, client brief 1 Dec 2026: restored, always the first block). It used to render only with saved inclusion lines, which
  // almost no Gift has (every Choice and most Surprises), so the page skipped straight to "Waar te gebruiken". Now built from the Gift's
  // existing content: Choice = the credit (chosen / fixed amount), where it is spent and the partial-spending rule; Surprise = the person
  // count; then the saved inclusions in order, and the full description when no inclusions were saved (Choice always: its description
  // is not shown above). Hidden only when none of that exists.
  const whatYouGet = inclusions.filter((line) => typeof line === 'string' && line.trim());
  const includedFacts = isOffer
    ? (peopleCount ? [peopleCount === 1 ? t('gp.persons_one', 'For 1 person') : t('gp.persons', 'For {n} people').replace('{n}', peopleCount)] : [])
    : [
      creditSelected
        ? t('gp.included.credit', 'Gift credit of {amount}').replace('{amount}', formatEuro(creditSelected))
        : t('gp.included.credit_choose', 'Gift credit in the amount you choose'),
      t('gift.a2.value_desc', 'To spend anywhere in the shop.'),
      t('gift.a2.term_parts', 'Use the credit in one go or in parts; the rest stays available.'),
    ];
  const includedText = (!isOffer || !whatYouGet.length) ? description : null;
  const hasIncluded = includedFacts.length > 0 || whatYouGet.length > 0 || !!includedText;
  const termLines = [
    t('gift.a2.term_valid', 'Valid for {period} after purchase.').replace('{period}', period),
    isOffer ? t('gift.a2.term_once', 'You use this Gift in one visit; it cannot be used in parts.') : t('gift.a2.term_parts', 'Use the credit in one go or in parts; the rest stays available.'),
    // only when the requirement is not already in the saved terms shown below (no duplicate line)
    ...(reservation.fromPrefix ? [t('gp.terms.reservation', 'Reservation required.')] : []),
  ];
  const needsPostcode = !!homeDelivery && !deliveryPc4 && !isUnavailable && !(isFlexible && !selectedAmountCents);
  function openWhereForPostcode() {
    setOpenPanels((prev) => new Set(prev).add('where'));
    setTimeout(() => {
      document.getElementById('gift-panel-where')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      document.querySelector('[data-testid=gift-delivery-pc4]')?.focus({ preventScroll: true });
    }, 60);
  }
  // Likes & Wishlist V3 (1 Dec 2026): heart + gift box, right-aligned on the first row below the photo (not in the business preview).
  const saveIcons = gift.is_preview || kids ? null : <GiftPageSaveIcons gift={gift} canWish={!isUnavailable} />;
  const typeLabel = isOffer ? t('gift.detail.badge_offer', 'Surprise') : t('gift.detail.badge_value', 'Choice');
  const viewerLabels = { open: t('gift.photo.open', 'View photo'), close: t('gift.photo.close', 'Close'), prev: t('gift.photo.prev', 'Previous photo'), next: t('gift.photo.next', 'Next photo') };

  // 23 Nov 2026 purchase flow: a purchase option opens the one popup; its choice (guided / editor / none) goes to the existing checkout route.
  function checkoutHref(kind, flow) {
    const q = new URLSearchParams(checkoutParams);
    q.set('flow', flow);
    return `/checkout/${gift.id}/personalise/${kind === 'self' ? 'self' : 'now'}?${q.toString()}`;
  }
  const TypeIcon = isOffer ? Gift : CreditCard;

  const ctaLabel = isUnavailable
    ? (isSoldOut ? t('gift.card.sold_out', 'Sold Out') : isExpired ? t('gift.card.expired', 'Expired') : t('gift.detail.unavailable_cta', 'Currently unavailable'))
    : `${t('gift.a2.cta', 'Choose this Gift')}${!isOffer && creditSelected ? ` · ${formatEuro(creditSelected)}` : ''}`;
  // only when the price differs from the credit (a €50 credit sold for €45) - otherwise the two buttons speak for themselves
  const ctaSub = !isOffer && priceCents != null && creditSelected != null && priceCents !== creditSelected
    ? t('gift.a2.you_pay', 'You pay {price}').replace('{price}', formatEuro(priceCents)) : null;
  const ctaPair = (
    <CtaPair
      t={t}
      disabled={ctaDisabled}
      unavailableLabel={isUnavailable ? ctaLabel : null}
      going={going}
      withHints
      onDisabledTap={needsPostcode ? openWhereForPostcode : null}
      // the checkout route each option leads to (the popup adds its choice as ?flow=): Gift, amount and delivery postcode
      selfHref={ctaDisabled ? null : `/checkout/${gift.id}/personalise/self${checkoutQuery}`}
      giveHref={ctaDisabled ? null : `/checkout/${gift.id}/personalise/now${checkoutQuery}`}
      onGo={(kind, e) => {
        handleCtaClick(e);
        if (e.defaultPrevented) return;
        // Checkout brief 02 (30 Nov 2026): Cadeau versturen opens the personalization directly; Zelf ontvangen ALWAYS goes straight to
        // checkout (Step 3) without a popup - a Gift Reveal is an optional addition offered there.
        if (kind === 'give') { setGoing('give'); router.push(checkoutHref('give', 'editor')); return; }
        setGoing('self');
        router.push(checkoutHref('self', 'none'));
      }}
    />
  );
  const kidsActions = kids ? (
    <KidsGiftActions gift={gift} amountCents={isFlexible ? selectedAmountCents : null} checkoutQuery={checkoutQuery} canCheckout={!ctaDisabled} unavailable={isUnavailable} />
  ) : null;
  const serviceTotal = (where) => (!kids && !isUnavailable && priceCents != null ? <ServiceTotal t={t} priceCents={priceCents} idSuffix={where} /> : null);

  return (
    <div className="bg-background pb-60 lg:!pb-12" style={barHeight ? { paddingBottom: Math.ceil(barHeight) + 16 } : undefined} data-testid="gift-page">
      <PageHeader
        onBack={() => router.back()}
        right={
          <div className="flex items-center gap-1">
            {/* Gift Page V2: the only Like is in the price block; the header keeps Share. Not in Kids (no sharing from the Kids world). */}
            {!kids && <button
              type="button"
              onClick={() => navigator.share?.({ title: heading, url: window.location.href }).catch(() => {})}
              aria-label={t('place.header.share', 'Share')}
              className="flex size-9 items-center justify-center rounded-full text-primary transition-colors hover:bg-accent active:scale-95"
            >
              <Share2 className="size-5" aria-hidden="true" />
            </button>}
          </div>
        }
      >
        <Link href={href('/home')} aria-label="LocalGifts, Home" className="inline-flex">
          <Image src="/brand/localgifts-logo.svg" alt="LocalGifts" width={217} height={66} className="h-8 w-auto object-contain mix-blend-multiply" />
        </Link>
      </PageHeader>
      {gift.is_preview && (
        <div role="status" className="mx-auto w-full max-w-6xl bg-amber-50 px-4 py-2 text-center text-xs font-medium text-amber-900 lg:px-8">
          {t('gift.detail.preview_banner', 'Preview — only your business can see this. It is not published yet.')}
        </div>
      )}

      <main className="mx-auto w-full max-w-6xl lg:px-8 lg:py-8">
        {!kids && <SavedForBanner giftId={gift.id} className="mx-4 mb-3 lg:mx-0" />}
        <div className="lg:grid lg:grid-cols-[1fr_480px] lg:gap-12">
        {isUnavailable && (
          <div className="mx-4 mb-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 shadow-xs lg:col-span-2 lg:mx-0">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 size-5 shrink-0 text-amber-600" aria-hidden="true" />
              <div className="space-y-1">
                <h2 className="text-sm font-bold text-amber-950">
                  {t('gift.detail.unavailable_title', 'This gift is currently unavailable')}
                </h2>
                <p className="text-xs leading-relaxed text-amber-800">
                  {isExpired
                    ? t('gift.detail.unavailable_expired', 'This gift expired on {date} and can no longer be purchased.').replace('{date}', new Date(gift.end_date).toLocaleDateString(locale === 'nl' ? 'nl-NL' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))
                    : isSoldOut
                      ? t('gift.detail.unavailable_sold_out', 'This gift is currently sold out.')
                      : gift.availability_state === 'not_redeemable'
                        ? t('gift.detail.unavailable_not_redeemable', 'This gift can no longer be bought or used. If you have a problem with a gift you own, contact support@localgifts.nl.')
                        : gift.availability_state === 'stopped_for_sale'
                          ? t('gift.detail.unavailable_stopped', 'This gift is not for sale right now. Gifts that were already bought can still be used.')
                          : t('gift.detail.unavailable_inactive', 'This gift is currently inactive or no longer listed.')}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* 1. Compact hero with the small type badge (phone ~2.4:1; desktop keeps the square photo column). */}
        <div className="lg:sticky lg:top-24 lg:self-start">
          <div className="group relative mx-4 mt-1 aspect-[12/5] overflow-hidden rounded-2xl bg-muted lg:mx-0 lg:mt-0 lg:aspect-square lg:rounded-3xl lg:border lg:border-border/50 lg:shadow-md" data-testid="gift-hero">
            <GiftImageGallery images={isVoucherGift(gift) ? valueGiftPhotos(gift) : gift.images} fallbackUrl={displayImageUrl} alt={heading} voucherGift={isVoucherGift(gift) ? voucherVisualGift : null} labels={viewerLabels} video={gift.video} />
            {/* A voucher prints the business name top-left, so its type badge sits top-right (12 Nov live review); photos keep top-left. */}
            <div className={`absolute top-2.5 ${isVoucherGift(gift) ? 'right-2.5' : 'left-2.5'}`} data-testid="gift-type-badge">
              <span className="flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-bold text-primary shadow-sm">
                <TypeIcon className="size-3.5" aria-hidden="true" />
                {typeLabel}
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-3 px-4 pt-3 lg:space-y-4 lg:p-0">
          {/* 2-4. Business · city, Gift name, t.w.v. (only a verified value above the price), description */}
          <div>
            <div className="flex min-h-11 items-center justify-between gap-3" data-testid="gift-merchant-row">
              {placeName ? (
                <p className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted-foreground" data-testid="gift-merchant">
                  <Store className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  <Link href={href(`/place/${gift.location?.id}`)} className="truncate font-bold text-navy transition-colors hover:text-primary">{placeName}</Link>
                  {cityName && <span className="shrink-0">· {cityName}</span>}
                </p>
              ) : <span />}
              {saveIcons}
            </div>
            <div className="flex items-start justify-between gap-3" data-testid="gift-title-row">
              <h1 className="min-w-0 text-2xl font-extrabold leading-tight tracking-tight text-navy lg:text-3xl" data-testid="gift-title">{heading}</h1>
            </div>
            {worthCents != null && !hidePrice && <p className="mt-0.5 text-[14px] font-bold text-navy" data-testid="gift-worth">{t('gp.worth', 'Worth {amount}').replace('{amount}', formatEuro(worthCents))}</p>}
            {subline && <p className="mt-0.5 line-clamp-3 whitespace-pre-line text-[14px] leading-snug text-navy/80" data-testid="gift-description">{subline}</p>}
            {kids && <KidsGiftFacts gift={gift} className="mt-2" />}
            {giveMatch && <div className="mt-3" data-testid="gift-give-match"><GiveMatchWhy match={giveMatch} locale={locale} t={t} /></div>}
          </div>

          {/* 5. Price (Offer / one amount) or the amount buttons (several amounts). 30 Nov 2026: no pink panel, no repeated type label
              (the badge on the photo carries it), the Like moved beside the title. */}
          {isOffer && !hidePrice && (
            <section className="flex items-baseline gap-2.5" data-testid="gift-price-box">
              <p className="text-[28px] font-extrabold leading-none text-navy" data-testid="gift-price">{formatEuro(priceCents)}</p>
              {peopleCount != null && (
                <p className="text-[13px] font-medium text-navy/75" data-testid="gift-persons">
                  {peopleCount === 1 ? t('gp.persons_one', 'For 1 person') : t('gp.persons', 'For {n} people').replace('{n}', peopleCount)}
                </p>
              )}
            </section>
          )}
          {noAmounts && (
            <>
              <p role="status" className="flex items-start gap-2 rounded-2xl bg-muted px-4 py-3 text-sm text-navy" data-testid="gift-no-amounts">
                <AlertCircle className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                {t('gift.a2.no_amounts', "This Gift can't be bought right now: the business hasn't set any amounts yet.")}
              </p>
            </>
          )}
          {!isOffer && !hidePrice && amountChips.length === 1 && (
            <section data-testid="voucher-amount-fixed">
              <p className="text-[28px] font-extrabold leading-none text-navy" data-testid={`amount-${amountChips[0].cents}`}>{formatEuro(amountChips[0].cents)}</p>
            </section>
          )}
          {!isOffer && !hidePrice && amountChips.length > 1 && (
            <section className="pt-1" data-testid="voucher-amounts">
              {/* 30 Nov 2026: plain heading (the amounts below say the range), compact buttons: light pink + red outline + check when selected */}
              <h2 className="text-lg font-extrabold leading-tight text-navy">{t('gift.a2.choose_amount', 'Choose an amount')}</h2>
              <div role="radiogroup" aria-label={t('gift.a2.choose_amount', 'Choose an amount')} className={`mt-2 grid gap-2 ${amountChips.length >= 4 ? 'grid-cols-4' : 'grid-cols-3'}`}>
                {amountChips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    role="radio"
                    aria-checked={chip.selected}
                    onClick={chip.onSelect}
                    className={`flex h-11 min-w-0 items-center justify-center gap-1 rounded-xl border-[1.5px] px-1 text-[15px] font-extrabold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 ${
                      chip.selected ? 'border-primary bg-accent text-primary' : 'border-border bg-background text-navy hover:border-primary/40'
                    }`}
                    data-testid="amount-chip"
                  >
                    <span data-testid={`amount-${chip.cents}`}>{formatEuro(chip.cents)}</span>
                    {chip.selected && <Check className="size-3.5 shrink-0 stroke-[3]" aria-hidden="true" data-testid="amount-check" />}
                  </button>
                ))}
              </div>
              {showAmountError && (
                <p role="alert" className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-destructive">
                  <AlertCircle className="size-3.5" aria-hidden="true" /> {t('gift.detail.choose_amount_error', 'Please choose an amount to continue.')}
                </p>
              )}
            </section>
          )}

          {/* 6-11. One flat section with subtle dividers (30 Nov 2026): redemption + validity on one line, then the independent blocks
              (closed by default) and the Store Page link, each a small red icon + title + chevron. */}
          <div className="divide-y divide-border/70 border-y border-border/70" data-testid="gift-info-section">
          <div className="flex items-stretch py-2.5" data-testid="gift-chips">
            {quickFacts.map((f, i) => (
              <div key={f.key} className={`flex min-w-0 flex-1 items-center justify-center gap-1.5 px-1.5 text-center ${i > 0 ? 'border-l border-border/70' : ''}`} data-testid="gift-fact">
                <f.icon className="size-[18px] shrink-0 text-primary" strokeWidth={1.8} aria-hidden="true" />
                <span className="text-[13px] font-bold leading-tight text-navy">{f.label}</span>
              </div>
            ))}
          </div>

          <div className="divide-y divide-border/70" data-testid="gift-panels">
            {hasIncluded && (
              <InfoPanel
                variant="flat"
                id="included" idPrefix="gift-panel" icon={Gift}
                title={t('gift.a2.what_you_get', 'What you get')}
                open={openPanels.has('included')} onToggle={togglePanel}
              >
                <ul className="space-y-1 text-[13px] leading-snug text-navy/80" data-testid="gift-what-you-get">
                  {includedFacts.map((line) => (
                    <li key={`fact-${line}`} className="flex items-start gap-2" data-testid="gift-included-fact"><Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" /><span>{line}</span></li>
                  ))}
                  {whatYouGet.map((line, i) => (
                    <li key={`${i}-${line}`} className="flex items-start gap-2" data-testid="gift-included-item"><Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" /><span>{line}</span></li>
                  ))}
                </ul>
                {includedText && <p className="whitespace-pre-line text-[13px] leading-snug text-navy/80" data-testid="gift-included-text">{includedText}</p>}
              </InfoPanel>
            )}

            <InfoPanel
              variant="flat"
              id="where" idPrefix="gift-panel" icon={MapPin}
              title={t('gp.where.title', 'Where to use')}
              sub={modes.map(modeLabel).join(' · ')}
              open={openPanels.has('where')} onToggle={togglePanel}
            >
              {modes.length > 1 && <p className="text-[12px] text-muted-foreground" data-testid="gift-usage-question">{usageT('us.chooseQ')}</p>}
              <ul className={`grid gap-2 ${modes.length === 1 ? 'grid-cols-1' : modes.length === 2 ? 'grid-cols-2' : modes.length === 3 ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'}`} data-testid="gift-modes">
                {modes.map((k) => {
                  const Icon = MODE_ICONS[k];
                  const detail = modeDetail(k);
                  const inner = (
                    <>
                      <Icon className="size-5 text-primary" aria-hidden="true" />
                      <span className="text-[13px] font-bold leading-tight text-navy">{modeLabel(k)}</span>
                      {detail && <span className="text-[11px] leading-tight text-navy/70" data-testid={k === 'on_site' ? 'gift-reservation' : undefined}>{detail}</span>}
                    </>
                  );
                  const on = k === selectedMode;
                  return (
                    <li key={k} className="flex" data-testid="gift-mode" data-mode={k} data-selected={modes.length > 1 ? String(on) : undefined}>
                      {modes.length > 1 ? (
                        <button
                          type="button"
                          aria-pressed={on}
                          onClick={() => setUsageMethod(k)}
                          className={`flex w-full flex-col items-center gap-0.5 rounded-xl px-2 py-2.5 text-center ring-inset transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${on ? 'bg-accent ring-2 ring-primary' : 'bg-muted/60 hover:bg-muted'}`}
                        >
                          {inner}
                        </button>
                      ) : (
                        <div className="flex w-full flex-col items-center gap-0.5 rounded-xl bg-muted/60 px-2 py-2.5 text-center">{inner}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
              {!modes.includes('on_site') && reservationRequired && !hasRules && (
                <p className="rounded-lg bg-muted/60 px-3 py-2 text-[13px] font-semibold text-navy" data-testid="gift-reservation">{reservationLabel}</p>
              )}
              {!kids && <UsageGuide
                guide={usageGuide}
                gift={gift}
                methods={modes}
                locale={locale}
                location={gift.location}
                before
                method={selectedMode}
                onMethodChange={setUsageMethod}
                hideSelector
                hideTitle
                className="pt-1"
              />}
              {homeDelivery && !isUnavailable && (
                <div className="pt-1">
                  <GiftDeliveryCheck variant="compact" giftId={gift.id} delivery={homeDelivery} onResult={setDeliveryPc4} initialPc4={deliveryPc4} />
                </div>
              )}
            </InfoPanel>

            <InfoPanel
              variant="flat"
              id="terms" idPrefix="gift-panel" testId="gift-terms" bodyTestId="gift-terms-body" icon={ShieldCheck}
              title={t('gift.a2.all_terms', 'All terms')}
              open={openPanels.has('terms')} onToggle={togglePanel}
            >
              <TermsBody lines={termLines} conditions={extraTerms} />
            </InfoPanel>

            {menuPhotos.length > 0 && (
              <InfoPanel
                variant="flat"
                id="menu" idPrefix="gift-panel" icon={Utensils}
                title={t('gp.menu.title', 'Menu & Prices')}
                open={openPanels.has('menu')} onToggle={togglePanel}
              >
                <GiftMenuCarousel photos={menuPhotos} t={t} viewerLabels={viewerLabels} />
              </InfoPanel>
            )}

            {gift.location?.id && (
              <InfoLinkCard
                variant="flat"
                href={href(`/place/${gift.location.id}`)}
                icon={Store}
                title={kids ? t('kids.gift.store', 'Explore this place') : t('gift.a2.view_place', 'View {name}').replace('{name}', placeName ?? '')}
                testId="gift-view-place"
              />
            )}
          </div>
          </div>

          {/* Desktop: the same two actions as the phone bar. */}
          <div className="hidden space-y-3 pt-1 lg:block" data-testid="gift-cta-desktop">
            {kidsActions ?? ctaPair}
            {!kids && ctaSub && <p className="text-center text-xs text-muted-foreground">{ctaSub}</p>}
            {serviceTotal('desktop') && <div className="border-t border-border pt-3">{serviceTotal('desktop')}</div>}
          </div>
        </div>

        </div>

        {/* Equivalent Alternatives Section */}
        {isUnavailable && alternatives.length > 0 && (
          <section className="mt-8 border-t border-border px-4 pt-8 lg:px-0">
            <div className="mb-4 space-y-1">
              <h2 className="text-xl font-extrabold text-navy">
                {kids ? t('kids.gift.alternatives', 'See other ideas') : t('gift.detail.alternatives_title', 'Equivalent Alternatives')}
              </h2>
              <p className="text-xs text-muted-foreground">
                {t('gift.detail.alternatives_sub', 'Check out these active gifts you can buy right now')}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {alternatives.map((altGift) => (
                <GiftCard key={altGift.id} gift={altGift} />
              ))}
            </div>
          </section>
        )}
        {kids && !isUnavailable && <KidsRelatedGifts gift={gift} />}
      </main>

      {/* 10. Sticky bar (23 Nov 2026 purchase flow): "Zelf ontvangen" + "Cadeau versturen" with their ownership line, then the Gift Service
          and the total to pay. */}
      <div ref={barRef} className="fixed inset-x-0 bottom-0 z-20 border-t border-border/70 bg-background px-4 pb-[max(10px,env(safe-area-inset-bottom))] pt-2.5 shadow-[0_-2px_8px_rgba(0,0,0,0.04)] lg:hidden [@media(max-height:700px)]:px-3 [@media(max-height:700px)]:pb-[max(6px,env(safe-area-inset-bottom))] [@media(max-height:700px)]:pt-2" data-testid="gift-cta">
        {kidsActions ?? ctaPair}
        {!kids && ctaSub && <p className="mt-1 truncate text-center text-xs text-navy/80" data-testid="gift-cta-sub">{ctaSub}</p>}
        {serviceTotal('bar') && <div className="mt-2 border-t border-border/70 pt-2 [@media(max-height:700px)]:mt-1.5 [@media(max-height:700px)]:pt-1">{serviceTotal('bar')}</div>}
      </div>
    </div>
  );
}
