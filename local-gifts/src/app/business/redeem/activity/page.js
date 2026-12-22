'use client';

/**
 * redeem.activity (spec §3 — "Recent activity, current business only",
 * TASK 14). Works identically for a full session or a Redeem PIN session
 * — both hit the same authenticated endpoint (GET .../lg/scan/recent),
 * which now accepts either (see routes/business.js's TASK 14 doc comment
 * on the gap this closed).
 */
import { giftTitle } from '@/lib/giftTitle';
import { motion, AnimatePresence } from 'motion/react';
import { PageHeader } from '@/components/shared/PageHeader';
import { Badge } from '@/components/ui/badge';
import { useRedeemAuth } from '@/hooks/useRedeemAuth';
import { useRecentRedemptions } from '@/hooks/useRedeem';
import { negativeCopy, money } from '@/lib/constants/redeem';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

// motion.dev, direct user request (2026-09-22) — shared entrance variants,
// same shape used across the rest of this app.
const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
};
const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.03 } },
};

export default function RedeemActivityPage() {
  const { t, locale } = useBusinessLocalization();
  const auth = useRedeemAuth();
  const { data, isLoading } = useRecentRedemptions(auth.locationId, auth.authHeaders, { limit: 30 });

  // Not named giftTitle: that shadowed the imported helper and called itself (endless recursion, page crash once there was a row).
  function rowGiftTitle(entry) {
    return giftTitle(entry.gift_instance?.gift, locale) || t('redeem.activity.giftFallback', 'Localgift');
  }

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title={t('redeem.activity.title', 'Recent activity')} backHref="/business/redeem" />

      <div className="p-4">
        {isLoading ? (
          <p className="text-sm text-muted-foreground">{t('redeem.activity.loading', 'Loading…')}</p>
        ) : !data?.redemptions?.length ? (
          <motion.p
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
            className="py-10 text-center text-sm text-muted-foreground"
          >
            {t('redeem.activity.noRedemptionsYet', 'No redemptions yet.')}
          </motion.p>
        ) : (
          <motion.ul
            variants={staggerContainer}
            initial="hidden"
            animate="visible"
            className="divide-y divide-border rounded-lg border border-border bg-card"
          >
            <AnimatePresence>
              {data.redemptions.map((r) => (
                <motion.li key={r.id} layout variants={fadeUp} exit={{ opacity: 0 }} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-navy">{rowGiftTitle(r)}</p>
                    <p className="text-xs text-muted-foreground">{new Date(r.redeemed_at).toLocaleString()}</p>
                  </div>
                  {r.result === 'success' ? (
                    <span className="shrink-0 text-sm font-semibold text-navy">{money(r.amount_cents)}</span>
                  ) : (
                    <Badge variant="destructive">{negativeCopy(t, r.reject_reason).title}</Badge>
                  )}
                </motion.li>
              ))}
            </AnimatePresence>
          </motion.ul>
        )}
      </div>
    </div>
  );
}
