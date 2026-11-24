'use client';

import { giftTitle } from '@/lib/giftTitle';
import { useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { motion, AnimatePresence } from 'motion/react';
import { Coins, Copy, Check, History, Wallet } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { SaleDetailSkeleton } from '@/components/shared/Skeletons';
import { SaleRefundPanel, SaleTimeline } from '@/components/business/SaleJourney';
import { VoucherCardBack } from '@/components/voucher/VoucherCardBack';
import { VoucherCardFront } from '@/components/voucher/VoucherCardFront';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useCurrentLocation } from '@/hooks/useLocations';
import { SaleDeliverySection } from '@/components/business/DeliveryRequests';
import { useSaleDetail } from '@/hooks/useSales';
import { saleGiftStatus, money } from '@/lib/constants/sales';
import { GIFT_TYPE } from '@/lib/constants/gifts';
import { describeSaleLoadError } from '@/lib/errors';
import { cardDate } from '@/lib/voucher/format';
import { fromIssuedVoucher } from '@/lib/voucher/model';
import { voucherCopy } from '@/lib/voucher/copy';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

/**
 * sales.detail (spec §7.1-§7.2, TASK 13), rebuilt for W02 Business Gift journey after Design_References/Latest_Mobile_Reference_NL.png: title and
 * pills, the original card front and back, amount / balance / status, the recorded timeline, the refund panel, the actions.
 *
 * Everything shown is what the server decided. `sale.voucher` is the card as a non-holder sees it, so no Gift-code or QR can be drawn here (the
 * reference's QR and code are sample data). `sale.actions` says which actions work for this viewer on this Gift; an unsupported one is not rendered.
 * Rule 35: the balance only exists for a Value Gift, and `balance_cents` is really absent for an Offer. The Sale Detail's three separate facts, delivery,
 * redemption and refund, each keep their own row.
 *
 * The title of a Value Gift is synthesized as "€X Gift Credit", the amount being the useful headline for one sale; an Offer shows its own title.
 */
const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
};
const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.06 } },
};

function Row({ label, children, tone = 'text-navy' }) {
  return (
    <div className="flex items-start justify-between gap-3 px-3 py-2.5 text-sm">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className={`min-w-0 break-words text-right font-medium ${tone}`}>{children}</dd>
    </div>
  );
}

function Stat({ icon: Icon, label, children }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1 p-3">
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon className="size-4 shrink-0 text-navy max-[359px]:hidden" aria-hidden="true" />
        <span className="min-w-0">{label}</span>
      </span>
      <span className="min-w-0 break-words text-base font-bold text-navy">{children}</span>
    </div>
  );
}

export default function SaleDetailPage() {
  const { t, locale } = useBusinessLocalization();
  const { id } = useParams();
  const { locationId } = useCurrentLocation();
  const { data: sale, isLoading, error } = useSaleDetail(locationId, id);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  if (isLoading || !locationId) {
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={t('sales.saleDetailTitle', 'Sale detail')} backHref="/business/sales" />
        <SaleDetailSkeleton />
      </div>
    );
  }
  if (error || !sale) {
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={t('sales.saleDetailTitle', 'Sale detail')} backHref="/business/sales" />
        <p role="alert" className="p-6 text-center text-sm text-destructive">{describeSaleLoadError(error, t)}</p>
      </div>
    );
  }

  const isValue = sale.type === GIFT_TYPE.VALUE && 'balance_cents' in sale;
  const { key: statusKey, variant: statusVariant } = saleGiftStatus(sale);
  const statusLabel = t(`sales.giftStatus.${statusKey}`, statusKey);
  const title = isValue
    ? `${money(sale.value_cents, locale)} ${t('sales.detail.giftCredit', 'Gift · Choice')}`
    : (giftTitle(sale.gift, locale) || t('sales.saleDetailTitle', 'Sale detail'));
  const card = fromIssuedVoucher(sale.voucher, locale);
  const typeLabel = voucherCopy(locale)(sale.type === GIFT_TYPE.VALUE ? 'preview.value_type' : 'preview.offer_type');
  const { can_resend: canResend, can_refund: canRefund, refund_unavailable: refundUnavailable } = sale.actions ?? {};
  const recipient = sale.recipient_name || sale.recipient_email;
  // A Gift that is used up or refunded has no validity left to report.
  const validUntil = ['REDEEMED', 'REFUNDED'].includes(sale.voucher?.status) ? null : cardDate(sale.expires_at);

  async function copySecureLink() {
    // The same path lib/email.js:sendLgGiftReceivedEmail builds (`/gifts/reveal/${secure_token}`); the customer app shares this origin.
    const url = `${window.location.origin}/gifts/reveal/${sale.secure_token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopyFailed(false);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyFailed(true);
    }
  }

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title={title} backHref="/business/sales" />

      <motion.div variants={staggerContainer} initial="hidden" animate="visible" className="flex min-w-0 flex-col gap-3 p-4">
        <motion.div variants={fadeUp} className="flex flex-wrap items-center gap-1.5">
          <Badge variant="muted">{typeLabel}</Badge>
          <Badge variant={statusVariant} data-testid="sale-status-pill">{statusLabel}</Badge>
        </motion.div>

        <SaleDeliverySection locationId={locationId} instanceId={id} />

        {card && (
          <motion.div variants={fadeUp} className="grid grid-cols-2 gap-2" data-testid="sale-card">
            <VoucherCardFront card={card} locale={locale} className="min-w-0 rounded-[3.6cqw] shadow-sm" />
            <VoucherCardBack card={card} locale={locale} className="min-w-0 rounded-[3.6cqw] shadow-sm" />
          </motion.div>
        )}

        <motion.div variants={fadeUp} className="flex divide-x divide-border rounded-xl border border-border bg-muted/30" data-testid="sale-stats">
          {isValue ? (
            <>
              <Stat icon={Coins} label={t('sales.detail.amount', 'Amount')}>{money(sale.value_cents, locale)}</Stat>
              <Stat icon={Wallet} label={t('sales.detail.remainingBalance', 'Remaining balance')}>{money(sale.balance_cents, locale)}</Stat>
            </>
          ) : (
            <Stat icon={Coins} label={t('sales.detail.price', 'Price')}>{money(sale.price_paid_cents, locale)}</Stat>
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-1 p-3">
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <History className="size-4 shrink-0 text-navy max-[359px]:hidden" aria-hidden="true" />
              {t('sales.detail.status', 'Status')}
            </span>
            <Badge variant={statusVariant} className="w-fit whitespace-normal">{statusLabel}</Badge>
          </div>
        </motion.div>

        <motion.div variants={fadeUp}><SaleTimeline events={sale.timeline} /></motion.div>
        <motion.div variants={fadeUp}><SaleRefundPanel refund={sale.refund} /></motion.div>

        <motion.dl variants={fadeUp} className="divide-y divide-border rounded-xl border border-border">
          <Row label={t('sales.detail.buyer', 'Buyer')}>{sale.buyer_name || sale.buyer_email}</Row>
          {sale.is_gift && recipient && <Row label={t('sales.detail.recipient', 'Recipient')}>{recipient}</Row>}
          {sale.gift_id && <Row label={t('sales.detail.giftId', 'Gift ID')}>{sale.gift_id}</Row>}
          {isValue && sale.price_paid_cents != null && sale.price_paid_cents !== sale.value_cents && (
            <Row label={t('sales.detail.pricePaid', 'Price paid')}>{money(sale.price_paid_cents, locale)}</Row>
          )}
          {sale.delivery_status && (
            <Row label={t('sales.detail.deliveryStatus', 'Delivery status')} tone={sale.delivery_status === 'delivery_failed' ? 'text-destructive' : 'text-navy'}>
              {t(`sales.deliveryStatus.${sale.delivery_status}`, sale.delivery_status)}
            </Row>
          )}
          <Row label={t('sales.detail.redemptionStatus', 'Redemption status')}>{t(`sales.redemptionStatus.${sale.redemption_status}`, sale.redemption_status)}</Row>
          {sale.refund && <Row label={t('sales.detail.refundStatus', 'Refund status')}>{t(`sales.refundPanel.${sale.refund.state}`, sale.refund.state)}</Row>}
          {validUntil && <Row label={t('sales.detail.validUntil', 'Valid until')}>{validUntil}</Row>}
        </motion.dl>

        {sale.delivery_status === 'delivery_failed' && (
          <motion.p variants={fadeUp} className="text-xs text-muted-foreground">{t('sales.detail.deliveryFailedHint', 'The email with this Gift could not be delivered. The Gift itself stays valid.')}</motion.p>
        )}

        {(canResend || canRefund) && (
          <motion.div variants={fadeUp} className="flex flex-col gap-2 min-[400px]:flex-row" data-testid="sale-actions">
            {canResend && (
              <Button className="h-auto min-h-10 min-w-0 flex-1 whitespace-normal py-2" render={<Link href={`/business/sales/${sale.id}/delivery`} />} nativeButton={false}>
                {t('sales.detail.resendGift', 'Resend Gift')}
              </Button>
            )}
            {canRefund && (
              <Button
                variant="outline"
                className="h-auto min-h-10 min-w-0 flex-1 whitespace-normal border-destructive py-2 text-destructive hover:bg-destructive/10"
                render={<Link href={`/business/sales/${sale.id}/refund`} />}
                nativeButton={false}
              >
                {t('sales.detail.refundGift', 'Refund Gift')}
              </Button>
            )}
          </motion.div>
        )}
        {refundUnavailable && (
          <motion.p variants={fadeUp} className="text-xs text-muted-foreground" data-testid="refund-unavailable">
            {t(`sales.refundUnavailable.${refundUnavailable}`, t('sales.refundUnavailable.other', 'This Gift cannot be refunded.'))}
          </motion.p>
        )}

        <motion.div variants={fadeUp}>
          <Button variant="outline" onClick={copySecureLink} className="h-auto min-h-10 w-full whitespace-normal py-2">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={copied ? 'copied' : 'copy'}
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                transition={{ duration: 0.15 }}
                className="flex items-center gap-2"
              >
                {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                {copied ? t('sales.detail.linkCopied', 'Link copied') : t('sales.detail.copySecureLink', 'Copy secure Gift link')}
              </motion.span>
            </AnimatePresence>
          </Button>
          {copyFailed && <p role="alert" className="mt-1.5 text-xs text-destructive">{t('sales.detail.copyFailed', 'The link could not be copied. Please try again.')}</p>}
        </motion.div>
      </motion.div>
    </div>
  );
}
