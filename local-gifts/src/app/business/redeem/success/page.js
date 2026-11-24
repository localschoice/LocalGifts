'use client';

/**
 * redeem.success (spec §8.2/§8.4, TASK 14) — the confirm outcome, success
 * or a genuine race-condition rejection (see redeem.verified's own doc
 * comment: the common "already redeemed" case is caught BEFORE reaching
 * here, at the check step itself; a rejection landing on this screen means
 * the gift's state changed in the brief window between check and confirm).
 */
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { Button } from '@/components/ui/button';
import { useRedeemFlowStore } from '@/stores/redeemFlowStore';
import { NEGATIVE_STATE, money } from '@/lib/constants/redeem';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

export default function RedeemSuccessPage() {
  const { t } = useBusinessLocalization();
  const router = useRouter();
  const { redeemResult, checkData } = useRedeemFlowStore();

  useEffect(() => {
    if (!redeemResult) router.replace('/business/redeem');
  }, [redeemResult, router]);

  if (!redeemResult) return null;

  function nextGift() {
    useRedeemFlowStore.getState().reset();
    router.push('/business/redeem');
  }

  // Real, pre-existing bug found while fixing the LG Card redeem flow
  // (direct user report): NEGATIVE_STATE.over_balance.title is a literal
  // `'Amount cannot exceed {balance}'` template that was never actually
  // interpolated anywhere — it rendered as the raw placeholder text,
  // verbatim, whenever an over-balance rejection reached this screen (a
  // real, if normally rare, race-condition path — see this page's own
  // header comment). The reject response itself carries no balance
  // (BACKEND's redeemGift/redeemLgCard 409 body is just `{error, reason}`),
  // so the last-known balance from the CHECK step (`checkData`, still in
  // scope here) is the best real data available, same "last-known state"
  // precedent redeem.verified's own expired/terminal receipts already use.
  const rejectCopy = !redeemResult.ok ? (NEGATIVE_STATE[redeemResult.reason] ?? null) : null;
  const rejectTitle = rejectCopy?.title?.includes('{balance}') && checkData
    ? rejectCopy.title.replace('{balance}', money(checkData.balance_cents))
    : rejectCopy?.title;

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title={t('redeem.common.title', 'Redeem')} backHref="/business/redeem" />

      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        {redeemResult.ok ? (
          <>
            <motion.div
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 400, damping: 20 }}
            >
              <CheckCircle2 className="size-12 text-success" />
            </motion.div>
            <motion.h2
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1, duration: 0.25, ease: 'easeOut' }}
              className="text-base font-semibold text-navy"
            >
              {t('redeem.success.redeemed', 'Redeemed!')}
            </motion.h2>
            <motion.p
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.18, duration: 0.25, ease: 'easeOut' }}
              className="max-w-xs text-sm text-muted-foreground"
            >
              {redeemResult.status === 'redeemed'
                ? t('redeem.success.fullyUsed', 'This gift has now been fully used.')
                : `${t('redeem.success.remainingBalancePrefix', 'Remaining balance:')} ${money(redeemResult.balance_cents)}`}
            </motion.p>
            {redeemResult.status === 'redeemed' && (
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.26, duration: 0.25 }}
                className="text-xs text-muted-foreground"
              >
                {t('redeem.success.reviewInviteSent', 'A review invite has been emailed to the customer.')}
              </motion.p>
            )}
          </>
        ) : (
          <>
            <motion.div
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 400, damping: 20 }}
            >
              <XCircle className="size-12 text-destructive" />
            </motion.div>
            <motion.h2
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1, duration: 0.25, ease: 'easeOut' }}
              className="text-base font-semibold text-navy"
            >
              {rejectTitle ?? t('redeem.success.redemptionFailed', 'Redemption failed')}
            </motion.h2>
            {checkData && (
              <motion.p
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.18, duration: 0.25, ease: 'easeOut' }}
                className="max-w-xs text-sm text-muted-foreground"
              >
                {/* Review-doc item 6 ("LG Card") — a card has no gift_title field. */}
                {checkData.is_lg_card ? t('redeem.verified.lgCardTitle', 'LocalGifts Card') : checkData.gift_title}
              </motion.p>
            )}
            {!rejectCopy && redeemResult.message && (
              <motion.p
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.18, duration: 0.25, ease: 'easeOut' }}
                className="max-w-xs text-sm text-muted-foreground"
              >
                {redeemResult.message}
              </motion.p>
            )}
          </>
        )}

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.32, duration: 0.25, ease: 'easeOut' }}
          className="mt-2 w-full max-w-xs"
        >
          <Button onClick={nextGift} className="w-full">
            {t('redeem.success.nextGift', 'Next Gift')}
          </Button>
        </motion.div>
      </div>
    </div>
  );
}
