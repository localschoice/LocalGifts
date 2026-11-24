'use client';

/**
 * W05 main stages 3-6: the compact Gift summary (thumbnail, name, value, status, View Gift) and the read-only modal it opens. Data
 * comes from `GET /api/business/me`'s `onboarding_gift`, the Gift record itself.
 *
 * The modal shows the real card with Front/Back tabs (S13/S14) in preview mode: QR, Gift-ID, Gift-code and dates are placeholders, so
 * nothing here can be mistaken for a redeemable voucher.
 */
import { useState } from 'react';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { CalendarDays, ChevronRight, Info, X } from 'lucide-react';
import { VoucherCardFront } from '@/components/voucher/VoucherCardFront';
import { VoucherCardViewer } from '@/components/voucher/VoucherCardViewer';
import { giftSummaryAmount, giftSummaryName } from '@/lib/giftSummary';
import { fill } from '@/lib/i18n/w05';
import { fromGiftPreview } from '@/lib/voucher/model';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

const STATUS_TONE = {
  in_review: 'bg-amber-100 text-amber-900',
  approved: 'bg-emerald-100 text-emerald-900',
  live: 'bg-emerald-100 text-emerald-900',
  changes_required: 'bg-amber-100 text-amber-900',
  rejected: 'bg-red-100 text-red-900',
};

/** The compact thumbnail. An Offer without a t.w.v. shows the neutral card: no colour is guessed. */
function GiftThumbnail({ gift, locale, alt }) {
  return <VoucherCardFront card={fromGiftPreview(gift, locale)} locale={locale} aria-label={alt} />;
}

export function OnboardingGiftSummary({ gift, status }) {
  const { t, locale } = useBusinessLocalization();
  const [open, setOpen] = useState(false);
  if (!gift) return null;

  const name = giftSummaryName(gift, locale);
  const amount = giftSummaryAmount(gift, locale);
  const altFront = fill(t('w05.modal.front_alt', 'Front of {gift_name} from {business_name}, value {amount}.'), { gift_name: name, business_name: gift.business_name, amount });
  const summary = fill(gift.type === 'value' ? t('w05.modal.value_summary', '{amount} · Flexible spending') : t('w05.modal.offer_summary', '{amount} · Surprise'), { amount });

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <div className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card p-3">
        <div className="w-28 shrink-0"><GiftThumbnail gift={gift} locale={locale} alt={altFront} /></div>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="truncate text-sm font-bold text-navy">{name}</p>
          <p className="text-sm font-semibold text-navy">{amount}</p>
          <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_TONE[status] ?? STATUS_TONE.in_review}`}>{t(`w05.status.${status}`, status)}</span>
          <DialogPrimitive.Trigger className="flex items-center gap-0.5 text-xs font-bold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            {t('w05.common.view_gift', 'View Gift')} <ChevronRight className="size-3.5" aria-hidden="true" />
          </DialogPrimitive.Trigger>
        </div>
      </div>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs" />
        <DialogPrimitive.Popup className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl bg-background p-4 shadow-xl focus-visible:outline-none">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <DialogPrimitive.Title className="break-words text-lg font-bold text-navy">{name}</DialogPrimitive.Title>
              <DialogPrimitive.Description className="text-sm text-muted-foreground">{summary}</DialogPrimitive.Description>
            </div>
            <DialogPrimitive.Close aria-label={t('w05.modal.close', 'Close Gift preview')} className="rounded-md p-1 text-navy hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <X className="size-5" aria-hidden="true" />
            </DialogPrimitive.Close>
          </div>
          <VoucherCardViewer className="mt-3" card={fromGiftPreview(gift, locale)} locale={locale} />
          <p className="mt-3 flex items-center gap-2 border-t border-border pt-3 text-sm text-navy">
            <CalendarDays className="size-4 shrink-0" aria-hidden="true" />
            {t('w05.common.validity', 'Valid for at least 24 months from purchase')}
          </p>
          <div className="mt-3 flex items-start gap-2.5 rounded-xl bg-sky-50 p-3 text-sm text-navy">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p><span className="font-semibold">{t('w05.common.preview_title', 'Preview — not redeemable.')}</span><br /><span className="text-xs text-muted-foreground">{t('w05.common.preview_body', 'Codes and dates are added after purchase.')}</span></p>
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** "Any questions? Get in touch": the existing support address, the destination the Rejected screen already uses. */
export function OnboardingSupportLine() {
  const { t } = useBusinessLocalization();
  return (
    <p className="text-center text-sm text-muted-foreground">
      {t('w05.common.support', 'Any questions?')}{' '}
      <a href="mailto:support@localgifts.nl" className="font-semibold text-primary hover:underline">{t('w05.common.contact', 'Get in touch')}</a>
    </p>
  );
}
