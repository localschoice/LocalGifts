'use client';

/**
 * mygift.offer.use / mygift.value.use (spec §3, screens 020/022) — TASK 27,
 * Part C. Pure read-only display, confirmed against the mocks before this
 * was built: QR + human-readable code + "Only staff can redeem this Gift."
 * There is NO redeem action, NO amount input, and this file never calls
 * `POST /api/lg/scan/redeem` or any staff-side equivalent — the business
 * commits the redemption on their own device (spec §11); this screen only
 * ever GETs the current state.
 *
 * ── Balance-refresh mechanism (§11: "never decrement balance only on the
 * client") ──
 * Redemption happens on a DIFFERENT device (staff's) while this screen may
 * still be open on the customer's — the natural moment to notice that is
 * when the customer looks back at their phone, i.e. a real browser
 * focus/visibility-regain event. This app already relies on TanStack
 * Query's own default `refetchOnWindowFocus: true` globally (nothing in
 * this codebase disables it — confirmed by grep before choosing this,
 * per this task's own brief). `useMyGiftDetailQuery(id, { live: true })`
 * additionally overrides `staleTime` to 0 for this one screen (see that
 * hook's own comment) so every focus-regain actually refetches, not just
 * ones more than 30s after the last fetch. No invented polling loop.
 *
 * ── Detecting a FRESH redemption to show the confirmation state (023/024/
 * 025) ──
 * "Adjust state during render" pattern (React's own documented approach,
 * matching this project's own established TASK 25 lesson — comparing to a
 * previous value held in state, not a ref written outside render) rather
 * than a useEffect: on each render, if the freshly-fetched `data` differs
 * from the last-seen snapshot AND the new status is 'redeemed' or
 * 'partially_redeemed', treat it as a live transition and show the
 * post-redemption confirmation instead of the QR. The `prevSnapshot != null`
 * guard is what prevents the very FIRST successful fetch (snapshot going
 * from null to real data) from being misread as "just redeemed" — only a
 * SECOND, different observation counts.
 *
 * ── The secret code display, a real decision ──
 * Voucher Strategy 1.0: a new Gift has a separate `gift_code`, shown here
 * as XXXX-XXXX (the server ignores the dash). The rest of this note is
 * about older Gifts, whose `gift_id_public` is still the code.
 * Confirmed by reading `lg.scan.service.js:getGiftInstanceForScan` directly:
 * matching is an exact, case-sensitive `.eq('gift_id_public', ...)`, no
 * normalization anywhere on staff's side. `gift_id_public` is generated via
 * `nanoid()`, whose default alphabet is `A-Za-z0-9_-` — it can genuinely
 * CONTAIN literal `-`/`_` characters. Mock 020/022 show a cosmetic
 * dash-grouped code ("ML7K-4P9X-2Q8R"); this was deliberately NOT
 * replicated — inserting decorative dashes into a string that may already
 * contain real ones would make it impossible for a customer (or staff
 * transcribing it) to tell a real character from a cosmetic separator, the
 * exact "corrupted a case-sensitive id" risk this project's own working
 * style doc warns about. The raw code is shown unbroken, with letter-
 * spacing (CSS only, no injected characters) for readability instead.
 */
import { useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, Check, Copy, HelpCircle, Info } from 'lucide-react';
import { useMyGiftDetailQuery } from '@/hooks/useMyGifts';
import { FlowHeader } from '@/components/customer/FlowHeader';
import { Skeleton } from '@/components/ui/skeleton';
import { formatEuro, formatDateTime } from '@/lib/formatCustomer';
import { useLocalization } from '@/providers/LocalizationProvider';

const USABLE_STATUSES = ['active', 'delivered', 'partially_redeemed'];

// ─── Local, self-contained copy dictionary — same pattern as
// components/reveal/RevealScreen.jsx's own `R` dictionary. Not the central
// lib/i18n/en.js|nl.js (parallel work is touching those files right now).
const COPY = {
  en: {
    giftNotFound: 'Gift not found',
    backToMyGifts: 'Back to My Gifts',
    useGiftTitle: 'Use Gift',
    active: 'Active',
    giftCredit: 'Gift · Choice',
    oneVisit: 'One visit',
    remainingOf: (amount) => `${amount} remaining`,
    showQrOrCode: 'Show this QR or code to staff',
    secretCode: 'Secret code',
    copyCode: 'Copy code',
    copied: 'Copied',
    staffOnly: 'Only staff can redeem this Gift.',
    needHelp: 'Need help?',
    giftUsed: 'Gift used',
    usedSuccessfullyAt: (place, when) => `Successfully used at ${place}${when ? `, ${when}` : ''}`,
    giftUpdated: 'Gift updated',
    usedSuccessfully: (amount) => `${amount} used`,
    remainingBalance: 'Remaining balance',
    fullyUsed: 'This Gift has been fully used.',
    useAgain: 'Use again',
    getHelp: 'Get help',
    back: 'Back',
    showAtShop: 'Show this at the shop.',
    useCredit: 'Use your store credit.',
    availableAmount: (amount) => `${amount} available`,
    orUseCode: 'Or use your gift code',
    amountToSpend: 'Amount to spend',
    shopEntersAmount: 'The shop enters the purchase amount.',
    shopConfirmsOffer: 'The shop confirms the use. Opening or showing does not redeem your gift.',
    shopConfirmsValue: 'Check the amount at the shop. Only a confirmed redemption lowers your balance.',
    backToMyGift: 'Back to my gift',
    keepRemaining: 'You keep any remaining credit.',
    successTitle: 'Done. Enjoy!',
    offerRedeemed: (title) => `${title || 'Your gift'} has been redeemed.`,
    atPlace: (place) => `At ${place}.`,
    stillHave: (amount) => `You still have ${amount} left.`,
    updatedInMyGifts: 'Your updated gift is in My Gifts.',
    toMyGifts: 'To My Gifts',
  },
  nl: {
    giftNotFound: 'Cadeau niet gevonden',
    backToMyGifts: 'Terug naar Mijn Cadeaus',
    useGiftTitle: 'Cadeau gebruiken',
    active: 'Actief',
    giftCredit: 'Gift · Zelf kiezen',
    oneVisit: 'Eén bezoek',
    remainingOf: (amount) => `${amount} resterend`,
    showQrOrCode: 'Toon deze QR-code of code aan het personeel',
    secretCode: 'Geheime code',
    copyCode: 'Code kopiëren',
    copied: 'Gekopieerd',
    staffOnly: 'Alleen personeel kan dit cadeau inwisselen.',
    needHelp: 'Hulp nodig?',
    giftUsed: 'Cadeau gebruikt',
    usedSuccessfullyAt: (place, when) => `Succesvol gebruikt bij ${place}${when ? `, ${when}` : ''}`,
    giftUpdated: 'Cadeau bijgewerkt',
    usedSuccessfully: (amount) => `${amount} gebruikt`,
    remainingBalance: 'Resterend saldo',
    fullyUsed: 'Dit cadeau is volledig gebruikt.',
    useAgain: 'Opnieuw gebruiken',
    getHelp: 'Hulp nodig',
    back: 'Terug',
    showAtShop: 'Laat dit zien bij de zaak.',
    useCredit: 'Gebruik je winkeltegoed.',
    availableAmount: (amount) => `${amount} beschikbaar`,
    orUseCode: 'Of gebruik je cadeaucode',
    amountToSpend: 'Te besteden bedrag',
    shopEntersAmount: 'De zaak voert het aankoopbedrag in.',
    shopConfirmsOffer: 'De zaak bevestigt het gebruik. Openen of tonen wisselt je cadeau niet in.',
    shopConfirmsValue: 'Controleer het bedrag bij de zaak. Alleen een bevestigde inwisseling verlaagt je saldo.',
    backToMyGift: 'Terug naar mijn cadeau',
    keepRemaining: 'Je houdt overgebleven tegoed.',
    successTitle: 'Gelukt. Veel plezier!',
    offerRedeemed: (title) => `${title || 'Je cadeau'} is ingewisseld.`,
    atPlace: (place) => `Bij ${place}.`,
    stillHave: (amount) => `Je hebt nog ${amount} tegoed.`,
    updatedInMyGifts: 'Je bijgewerkte cadeau staat in Mijn Gifts.',
    toMyGifts: 'Naar Mijn Gifts',
  },
};

function copyFor(locale) {
  return COPY[locale === 'en' ? 'en' : 'nl'];
}

export function UseGiftScreen() {
  const { instanceId } = useParams();
  const router = useRouter();
  const { locale } = useLocalization();
  const t = copyFor(locale);
  const { data, isLoading, isError } = useMyGiftDetailQuery(instanceId, { live: true });

  // See this file's header comment for the full "adjust state during
  // render" reasoning.
  const [prevSnapshot, setPrevSnapshot] = useState(null);
  const [justRedeemed, setJustRedeemed] = useState(null);
  const [dismissedConfirmation, setDismissedConfirmation] = useState(false);

  let freshRedemptionNow = false;
  if (data) {
    const changed = !prevSnapshot || prevSnapshot.status !== data.status || prevSnapshot.balance_cents !== data.balance_cents;
    if (changed) {
      const isFreshRedemption = prevSnapshot != null && (data.status === 'redeemed' || data.status === 'partially_redeemed');
      if (isFreshRedemption) {
        freshRedemptionNow = true;
        setJustRedeemed(data);
        setDismissedConfirmation(false);
      }
      setPrevSnapshot({ status: data.status, balance_cents: data.balance_cents });
    }
  }

  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-lg space-y-3 p-4">
        <Skeleton className="h-40 w-full rounded-t-3xl" />
        <Skeleton className="mx-auto h-48 w-48 rounded-xl" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-sm font-medium">{t.giftNotFound}</p>
        <Link href="/my-gifts" className="text-sm text-primary underline">{t.backToMyGifts}</Link>
      </div>
    );
  }

  // A gift that was never usable to begin with (e.g. a direct visit to
  // /use for an already-expired one) has nothing to show here — bounce
  // back to Detail, which has the correct read-only state for it.
  if (!USABLE_STATUSES.includes(data.status) && !justRedeemed && !freshRedemptionNow) {
    router.replace(`/my-gifts/${instanceId}`);
    return null;
  }
  // A redemption noticed during this very render: React re-renders right away with `justRedeemed` set,
  // so render nothing for this discarded pass (and, above, don't bounce to Detail for it).
  if (freshRedemptionNow) return null;

  if (justRedeemed && !dismissedConfirmation) {
    return (
      <RedemptionConfirmation
        data={justRedeemed}
        stillUsable={USABLE_STATUSES.includes(justRedeemed.status)}
        onUseAgain={() => setDismissedConfirmation(true)}
        t={t}
      />
    );
  }

  return <QrDisplay data={data} onBack={() => router.back()} t={t} />;
}

// ─── Normal QR display (020/022) ─────────────────────────────────────────

function QrDisplay({ data, onBack, t }) {
  const isOffer = data.type === 'offer';
  const title = isOffer ? (data.gift?.title_en || data.gift?.title_nl) : `${formatEuro(data.value_cents)} ${t.giftCredit}`;
  const [copied, setCopied] = useState(false);

  // A new Gift's public ID is not a code. `voucher` is absent only on the older response shape.
  const secretCode = data.voucher ? data.voucher.gift_code : data.gift_id_public;

  function copyCode() {
    navigator.clipboard?.writeText(secretCode).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => {});
  }

  // Mock #52 p.35 (offer) / p.36 (value): big title + muted sub line, a soft rounded QR card,
  // the code as a tinted pill, a soft info notice and a text link back.
  const subtitle = isOffer
    ? [title, data.location?.name].filter(Boolean).join(' · ')
    : [data.location?.name, t.availableAmount(formatEuro(data.balance_cents))].filter(Boolean).join(' · ');

  return (
    <div className="mx-auto w-full max-w-lg pb-10">
      <FlowHeader onBack={onBack} backLabel={t.back} />

      <div className="px-6 pt-2">
        <h1 className="text-[32px] font-extrabold leading-[1.1] tracking-tight text-navy">{isOffer ? t.showAtShop : t.useCredit}</h1>
        <p className="mt-3 text-base text-muted-foreground">{subtitle}</p>

        <div className="mx-auto mt-8 flex w-full max-w-[300px] flex-col items-center rounded-[28px] bg-muted p-6" data-testid="use-qr-card">
          {data.qr_code_base64 && (
            // eslint-disable-next-line @next/next/no-img-element -- a base64 data URI, not a Next/Image-optimizable remote asset
            <img src={data.qr_code_base64} alt="Redemption QR code" className="size-48 rounded-2xl bg-white p-2" />
          )}
          <p className="mt-4 text-center text-xs font-bold uppercase tracking-wide text-muted-foreground">{t.showQrOrCode}</p>
        </div>

        {secretCode && <section className="mt-6 text-center">
          <p className="text-base font-bold text-navy">{t.orUseCode}</p>
          <div className="mx-auto mt-3 flex max-w-full items-center justify-center gap-2 rounded-2xl bg-accent px-5 py-3">
            <p className="break-all font-mono text-xl font-extrabold tracking-widest text-primary" aria-label={t.secretCode}>{secretCode}</p>
            <button type="button" onClick={copyCode} aria-label={t.copyCode} className="flex size-11 shrink-0 items-center justify-center rounded-full text-primary hover:bg-white/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <Copy className="size-4" aria-hidden="true" />
            </button>
          </div>
          {copied && <p className="mt-1 text-xs text-primary" role="status">{t.copied}</p>}
        </section>}

        {!isOffer && (
          <div className="mt-6 border-b border-border pb-4">
            <p className="text-base font-bold text-navy">{t.amountToSpend}</p>
            <p className="mt-1 text-sm text-muted-foreground">{t.shopEntersAmount}</p>
          </div>
        )}

        <div className="mt-6 flex items-start gap-3 rounded-2xl bg-muted px-5 py-4 text-sm text-foreground">
          <Info className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
          <p>{isOffer ? t.shopConfirmsOffer : t.shopConfirmsValue}</p>
        </div>

        <Link href={`/my-gifts/${data.id}`} className="mt-8 block min-h-11 py-2 text-center text-[15px] font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
          {isOffer ? t.backToMyGift : t.keepRemaining}
        </Link>
        <Link href="/support" className="mt-1 flex items-center justify-center gap-1.5 text-sm text-muted-foreground">
          <HelpCircle className="size-4" aria-hidden="true" /> {t.needHelp}
        </Link>
      </div>
    </div>
  );
}

// ─── Live post-redemption confirmation (023/024/025) ─────────────────────
// Reached only by noticing a REAL server-side change while this screen was
// open — never by this app performing a redemption itself.
// Mock #52 p.37 (offer) / p.38 (value): "Gelukt. Veel plezier!" + soft circle with a check,
// a bold line, a muted sub line, a soft notice, and a full-width "Naar Mijn Gifts" CTA.

function RedemptionConfirmation({ data, stillUsable, onUseAgain, t }) {
  const isOffer = data.type === 'offer';
  const isFullyUsed = data.status === 'redeemed';
  const usedAmount = data.latest_redemption?.amount_cents;
  const router = useRouter();
  const offerTitle = data.gift?.title_en || data.gift?.title_nl;

  let headline;
  let sub;
  if (isOffer) {
    headline = t.offerRedeemed(offerTitle);
    sub = data.location?.name ? t.atPlace(data.location.name) : null;
  } else {
    headline = usedAmount != null ? t.usedSuccessfully(formatEuro(usedAmount)) : t.giftUpdated;
    sub = isFullyUsed ? t.fullyUsed : t.stillHave(formatEuro(data.balance_cents));
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col" data-testid="redemption-confirmation">
      <FlowHeader onBack={() => router.push('/my-gifts')} backLabel={t.back} />
      <div className="flex flex-1 flex-col px-6 pb-8 pt-2">
        <h1 className="text-[32px] font-extrabold leading-[1.1] tracking-tight text-navy">{t.successTitle}</h1>

        <div className="flex flex-col items-center py-12 text-center">
          <span className="flex size-44 items-center justify-center rounded-full bg-accent" aria-hidden="true">
            <Check className="size-20 text-primary" strokeWidth={1.6} />
          </span>
          <p className="mt-10 text-[26px] font-extrabold leading-tight tracking-tight text-navy">{headline}</p>
          {sub && <p className="mt-3 text-base text-muted-foreground">{sub}</p>}
          {!isOffer && !isFullyUsed && data.value_cents > 0 && (
            <div className="mt-5 h-1.5 w-48 overflow-hidden rounded-full bg-muted" aria-hidden="true">
              <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round(((data.value_cents - data.balance_cents) / data.value_cents) * 100)}%` }} />
            </div>
          )}
        </div>

        <div className="flex items-start gap-3 rounded-2xl bg-muted px-5 py-4 text-sm text-foreground">
          <Info className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
          <p>{t.updatedInMyGifts}</p>
        </div>

        <div className="mt-auto flex flex-col gap-3 pt-8">
          {stillUsable && (
            <button type="button" onClick={onUseAgain} className="min-h-11 text-center text-[15px] font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              {t.useAgain}
            </button>
          )}
          <Link href="/my-gifts" className="flex h-14 items-center justify-between rounded-2xl bg-primary px-6 text-base font-bold text-primary-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
            <span className="flex-1 pl-6 text-center">{t.toMyGifts}</span>
            <ArrowRight className="size-5" aria-hidden="true" />
          </Link>
          <Link href="/support" className="text-center text-sm text-muted-foreground">{t.getHelp}</Link>
        </div>
      </div>
    </div>
  );
}
