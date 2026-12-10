'use client';

/**
 * Additional task #3 (30 Nov 2026, "Redemption Confirmation"): a full-screen success state on the customer's phone the moment staff
 * redeem the Gift (large green checkmark, "Gift verzilverd!", the business, the amount used and the remaining balance), then the
 * updated Gift journey with the redemption status and balance. Continues after a few seconds or with the button.
 *
 * Only shown from a live status change (hooks/useRedemptionWatch.js) on a screen that shows the holder's QR / code: the sender's view,
 * Reveal previews and the code-free shared Reveal never mount it. The journey is the shared GiftJourney, fed with the Gift data the page
 * already had plus the fresh uses from the status answer, so nothing is computed twice.
 *
 * @param {object} props
 * @param {object} props.event         the redemption-status answer that showed the new redemption
 * @param {object} props.gift          the page's Gift data (type, location, delivered_at, role, ...)
 * @param {string} props.locale
 * @param {'received'|'self'} props.role
 * @param {(e: object) => boolean} [props.journeyFilter] drop journey events the page has no data for (the Gift link)
 * @param {string} props.finishLabel   label of the last button
 * @param {() => void} props.onFinish
 * @param {string} [props.instanceId]  the signed-in owner's Gift (Haarlem pilot: verified redeemer + Q04 card)
 * @param {string} [props.revealToken] the Gift link token (same, as link holder)
 */
import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { GiftJourney } from '@/components/mygifts/GiftJourney';
import { formatEuro } from '@/lib/formatCustomer';
import { redeemConfirmCopy } from '@/lib/i18n/redeemConfirm';
import { useRedemptionConfirmation } from '@/hooks/useRedemptionConfirmation';
import { ContactPermissionCard } from '@/components/redeemConfirm/ContactPermissionCard';

export const AUTO_CONTINUE_MS = 6000;

export function RedemptionSuccess({ event, gift, locale, role, journeyFilter, finishLabel, onFinish, instanceId, revealToken }) {
  const t = redeemConfirmCopy(locale);
  const [phase, setPhase] = useState('success');
  // Haarlem pilot: tell the server this device saw the redemption; the answer may carry the optional Q04 card (shown after success).
  const { offer, sessionId } = useRedemptionConfirmation({ instanceId, revealToken, event });
  const [q04Open, setQ04Open] = useState(true);
  const holdOnSuccess = !!offer && q04Open;
  const headingRef = useRef(null);

  const isOffer = (event.type ?? gift?.type) === 'offer';
  const fullyUsed = event.status === 'redeemed';
  const used = event.last_redemption?.amount_cents;
  const balance = event.balance_cents;
  const place = gift?.location?.name;

  useEffect(() => {
    headingRef.current?.focus();
  }, [phase]);

  useEffect(() => {
    if (phase !== 'success' || holdOnSuccess) return undefined; // never auto-continue away from an open question
    const timer = setTimeout(() => setPhase('journey'), AUTO_CONTINUE_MS);
    return () => clearTimeout(timer);
  }, [phase, holdOnSuccess]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    function onKey(e) {
      if (e.key === 'Escape') {
        if (phase === 'success') setPhase('journey');
        else onFinish();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [phase, onFinish]);

  const announcement = isOffer
    ? t('announceOffer')
    : fullyUsed
      ? t('announceValueFull', { amount: used != null ? formatEuro(used) : '' })
      : t('announceValuePartial', { amount: used != null ? formatEuro(used) : '', balance: formatEuro(balance ?? 0) });

  // The journey reads the page's Gift data with the fresh redemption state on top.
  const journeyData = { ...gift, status: event.status, balance_cents: isOffer ? gift?.balance_cents : balance, redemptions: event.redemptions ?? gift?.redemptions ?? [] };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="redeem-confirm-title"
      data-testid="redeem-confirm"
      data-phase={phase}
      className="fixed inset-0 z-[100] overflow-y-auto bg-background text-foreground"
    >
      <p role="alert" className="sr-only" data-testid="redeem-confirm-announce">{announcement}</p>

      {phase === 'success' ? (
        <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col items-center justify-center px-6 py-10 text-center">
          <span
            className="flex size-36 items-center justify-center rounded-full bg-emerald-600 shadow-lg shadow-emerald-600/30 motion-safe:animate-in motion-safe:zoom-in-50 motion-safe:fade-in motion-safe:duration-500 sm:size-44"
            data-testid="redeem-confirm-check"
            aria-hidden="true"
          >
            <Check className="size-20 text-white sm:size-24" strokeWidth={3} />
          </span>
          <h1 id="redeem-confirm-title" ref={headingRef} tabIndex={-1} className="mt-8 text-[34px] font-extrabold leading-[1.1] tracking-tight text-navy focus:outline-none">
            {t('title')}
          </h1>
          {place && <p className="mt-3 text-lg font-semibold text-foreground" data-testid="redeem-confirm-place">{t('atPlace', { place })}</p>}

          {isOffer ? (
            <p className="mt-4 text-base text-muted-foreground">{t('offerUsed')} {t('enjoy')}</p>
          ) : (
            <div className="mt-6 w-full max-w-xs space-y-3">
              {used != null && <p className="text-2xl font-extrabold text-navy" data-testid="redeem-confirm-used">{t('used', { amount: formatEuro(used) })}</p>}
              {fullyUsed ? (
                <p className="text-base text-muted-foreground" data-testid="redeem-confirm-full">{t('fullyUsed')}</p>
              ) : (
                <div className="rounded-2xl bg-muted px-5 py-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('remaining')}</p>
                  <p className="text-3xl font-extrabold text-navy" data-testid="redeem-confirm-balance">{formatEuro(balance ?? 0)}</p>
                </div>
              )}
            </div>
          )}

          {offer && (
            <div className="mt-8 w-full max-w-sm">
              <ContactPermissionCard
                offer={offer}
                instanceId={instanceId}
                revealToken={revealToken}
                sessionId={sessionId}
                locale={locale}
                onSettled={(s) => { if (s === 'skipped') setQ04Open(false); }}
              />
            </div>
          )}

          <button
            type="button"
            onClick={() => setPhase('journey')}
            data-testid="redeem-confirm-continue"
            className="mt-10 flex h-14 w-full max-w-sm items-center justify-center rounded-2xl bg-primary px-6 text-base font-bold text-primary-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            {t('viewJourney')}
          </button>
          {!holdOnSuccess && <p className="mt-3 text-xs text-muted-foreground">{t('autoNote')}</p>}
        </div>
      ) : (
        <div className="mx-auto w-full max-w-lg px-6 py-10" data-testid="redeem-confirm-journey">
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-600" aria-hidden="true">
              <Check className="size-5 text-white" strokeWidth={3} />
            </span>
            <h1 id="redeem-confirm-title" ref={headingRef} tabIndex={-1} className="text-2xl font-extrabold tracking-tight text-navy focus:outline-none">{t('journeyTitle')}</h1>
          </div>
          {place && <p className="mt-2 text-base text-muted-foreground">{place}</p>}

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl bg-muted px-5 py-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('statusLabel')}</p>
              <p className="text-lg font-bold text-navy" data-testid="redeem-confirm-status">{fullyUsed ? t('statusUsed') : t('statusPartial')}</p>
            </div>
            {!isOffer && (
              <div className="rounded-2xl bg-muted px-5 py-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('remaining')}</p>
                <p className="text-lg font-bold text-navy" data-testid="redeem-confirm-journey-balance">{formatEuro(balance ?? 0)}</p>
              </div>
            )}
          </div>

          <GiftJourney data={journeyData} role={role} filter={journeyFilter} className="mt-6" />

          <button
            type="button"
            onClick={onFinish}
            data-testid="redeem-confirm-finish"
            className="mt-8 flex h-14 w-full items-center justify-center rounded-2xl bg-primary px-6 text-base font-bold text-primary-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            {finishLabel ?? t('done')}
          </button>
        </div>
      )}
    </div>
  );
}
