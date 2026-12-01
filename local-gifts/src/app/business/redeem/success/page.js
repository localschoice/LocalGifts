'use client';

/**
 * redeem.success: the outcome of a confirmed redemption, for a QR scan and a typed code alike (both reach it only through the confirm
 * step on redeem.verified, so scanning alone never shows success).
 *
 * #11 Business Redemption Confirmation (1 Dec 2026): success = large green checkmark, "Cadeau succesvol verzilverd", the Gift name, the
 * redeemed amount (Value; an Offer has none), the remaining balance after a partial redemption, and "Gereed" back to the scanner.
 * Only reached after the server confirmed the redemption (or replayed that confirmation for the same attempt's Idempotency-Key).
 * A definite refusal shows "Verzilvering mislukt", or "Deze verzilvering is al verwerkt" when the Gift was already redeemed or its
 * balance changed because of another redemption; "Probeer opnieuw" checks the Gift again so staff see its current state before any
 * new redemption. A refusal never deducted anything.
 */
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { Check, XCircle } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { Button } from '@/components/ui/button';
import { useRedeemAuth } from '@/hooks/useRedeemAuth';
import { redeemApi } from '@/services/api';
import { useRedeemFlowStore } from '@/stores/redeemFlowStore';
import { money } from '@/lib/constants/redeem';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

const rise = (delay) => ({ initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { delay, duration: 0.25, ease: 'easeOut' } });

export default function RedeemSuccessPage() {
  const { t } = useBusinessLocalization();
  const router = useRouter();
  const auth = useRedeemAuth();
  const { redeemResult, giftIdPublic, setChecked } = useRedeemFlowStore();
  const [rechecking, setRechecking] = useState(false);

  // Not while "Try again" re-checks: setChecked() clears the result right before that navigates to the confirm screen.
  useEffect(() => {
    if (!redeemResult && !rechecking) router.replace('/business/redeem');
  }, [redeemResult, rechecking, router]);

  if (!redeemResult) return null;

  function done() {
    useRedeemFlowStore.getState().reset();
    router.push('/business/redeem');
  }

  // Try again after a refusal: check the same Gift again (a harmless read) and show its current state on the confirm screen.
  async function checkAgain() {
    if (!giftIdPublic || !auth.locationId) return done();
    setRechecking(true);
    try {
      const { data } = await redeemApi.checkGift(auth.locationId, giftIdPublic, auth.authHeaders);
      setChecked(giftIdPublic, data);
      router.push('/business/redeem/verified');
    } catch (err) {
      if (err.response?.status === 404) {
        setChecked(giftIdPublic, null);
        router.push('/business/redeem/verified');
      } else {
        setRechecking(false);
      }
    }
  }

  const r = redeemResult;
  const partial = r.ok && r.isValue && r.status === 'partially_redeemed';

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title={t('redeem.common.title', 'Redeem')} backHref="/business/redeem" />

      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
        {r.ok ? (
          <div data-testid="redeem-success" data-status={r.status} className="flex w-full flex-col items-center gap-4">
            <motion.div
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 380, damping: 18 }}
              className="flex size-28 items-center justify-center rounded-full bg-success shadow-lg shadow-success/30"
              aria-hidden="true"
            >
              <Check className="size-16 text-success-foreground" strokeWidth={3} />
            </motion.div>
            <motion.h2 {...rise(0.1)} className="text-xl font-bold text-navy">
              {t('redeem.done.title', 'Gift successfully redeemed')}
            </motion.h2>
            {r.giftTitle && (
              <motion.p {...rise(0.16)} data-testid="redeem-success-gift" className="max-w-xs text-base font-medium text-navy">
                {r.giftTitle}
              </motion.p>
            )}
            {r.isValue && (
              <motion.dl {...rise(0.22)} className="w-full max-w-xs space-y-2 rounded-xl border border-border bg-card p-4 text-sm">
                {Number.isFinite(r.redeemed_cents) && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">{t('redeem.done.redeemedAmount', 'Redeemed amount')}</dt>
                    <dd data-testid="redeem-success-amount" className="font-semibold text-navy">{money(r.redeemed_cents)}</dd>
                  </div>
                )}
                {partial && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">{t('redeem.done.remainingBalance', 'Remaining balance')}</dt>
                    <dd data-testid="redeem-success-balance" className="font-semibold text-navy">{money(r.balance_cents)}</dd>
                  </div>
                )}
              </motion.dl>
            )}
            {r.status === 'redeemed' && (
              <motion.p {...rise(0.28)} className="max-w-xs text-xs text-muted-foreground">
                {t('redeem.success.fullyUsed', 'This gift has now been fully used.')}
              </motion.p>
            )}
          </div>
        ) : (
          <div data-testid="redeem-failed" data-reason={r.reason} className="flex w-full flex-col items-center gap-3">
            <motion.div initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 400, damping: 20 }}>
              <XCircle className="size-16 text-destructive" aria-hidden="true" />
            </motion.div>
            <motion.h2 {...rise(0.1)} className="text-lg font-bold text-navy">
              {r.alreadyProcessed ? t('redeem.failed.alreadyProcessed', 'This redemption has already been processed') : t('redeem.failed.title', 'Redemption failed')}
            </motion.h2>
            {r.giftTitle && (
              <motion.p {...rise(0.16)} className="max-w-xs text-sm font-medium text-navy">
                {r.giftTitle}
              </motion.p>
            )}
            <motion.p {...rise(0.2)} className="max-w-xs text-sm text-muted-foreground">
              {r.alreadyProcessed
                ? t('redeem.failed.alreadyProcessedBody', 'Check the Gift again to see its current balance.')
                : t(`redeem.failed.reason.${r.reason}`, t('redeem.failed.reason.invalid_status', "This Gift can't be redeemed right now"))}
            </motion.p>
          </div>
        )}

        <motion.div {...rise(0.32)} className="mt-2 flex w-full max-w-xs flex-col gap-2">
          {!r.ok && (
            <Button onClick={checkAgain} disabled={rechecking} data-testid="redeem-failed-retry" className="w-full">
              {t('redeem.failed.retry', 'Try again')}
            </Button>
          )}
          <Button onClick={done} data-testid="redeem-done" variant={r.ok ? 'default' : 'outline'} className="h-12 w-full text-base font-semibold">
            {t('redeem.done.button', 'Done')}
          </Button>
        </motion.div>
      </div>
    </div>
  );
}
