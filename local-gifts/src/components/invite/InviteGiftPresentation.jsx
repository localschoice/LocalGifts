'use client';

/**
 * Gift Reveal & Invite integration (client brief FINAL V9, 3 Dec 2026, sections 6, 7 and 12): "Bekijk de Gift" on a public Gift-linked
 * invitation. The Gift presentation of the Gift Reveal (the box, then the Gift) built from the invitation's code-free Gift summary
 * (GET /api/lg/invite/:token `gift`): the preview voucher has no QR code, Gift code, balance, expiry, claim or redeem action, exactly like
 * the Reveal-only share link. Opens directly, whatever the RSVP. Redeeming stays with the Gift's owner (their own personal link / account).
 */
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GiftRevealPreview } from '@/components/reveal/v10/GiftRevealV10';
import { fromGiftPreview } from '@/lib/voucher/model';

export function InviteGiftPresentation({ gift, view, locale, t, onClose }) {
  const loc = locale === 'en' ? 'en' : 'nl';
  const [slide, setSlide] = useState(3);
  const closeRef = useRef(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });
  useEffect(() => {
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = 'hidden';
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e) => { if (e.key === 'Escape') onCloseRef.current?.(); };
    document.addEventListener('keydown', onKey);
    return () => { html.style.overflow = prev; document.removeEventListener('keydown', onKey); };
  }, []);

  const isValue = gift.type === 'value';
  const voucherCard = fromGiftPreview({ type: gift.type, value_cents: gift.value_cents, title_nl: gift.title_nl, title_en: gift.title_en, business_name: gift.business_name, city: gift.city, show_value_on_voucher: false }, loc);
  const summary = {
    businessName: gift.business_name ?? '',
    city: gift.city ?? '',
    isValue,
    amountCents: isValue ? gift.value_cents ?? null : null,
    offerTitle: loc === 'en' ? gift.title_en || gift.title_nl : gift.title_nl || gift.title_en,
  };
  const teaser = { recipient_name: null, sender_name: view.sender_name ?? null, card_enabled: true, personalised: true };

  return (
    <div className="theme-light fixed inset-0 z-[70] overflow-y-auto bg-white text-foreground" role="dialog" aria-modal="true" aria-label={t('gi.view_gift', 'View the Gift')} data-testid="invite-gift-presentation" data-slide={slide}>
      <div className="mx-auto flex w-full max-w-md items-center px-3 pt-2">
        <button ref={closeRef} type="button" onClick={onClose} className="inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-navy hover:bg-muted" data-testid="invite-gift-back">
          <ArrowLeft className="size-4" aria-hidden="true" />{t('gi.gift.back', 'Back to the invitation')}
        </button>
      </div>
      <GiftRevealPreview slide={slide} onSlideChange={setSlide} teaser={teaser} voucherCard={voucherCard} gift={summary} locale={loc} playKey={slide === 3 ? 1 : 0} />
      {slide === 4 && (
        <div className="mx-auto max-w-md space-y-3 px-6 pb-[max(24px,env(safe-area-inset-bottom))]">
          <p className="flex items-start gap-2 text-[13px] leading-snug text-muted-foreground" data-testid="invite-gift-view-only">
            <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{t('gi.gift.view_only', 'You are viewing the Gift that comes with this invitation. Only the person it belongs to can use it.')}
          </p>
          <Button variant="outline" className="h-12 w-full rounded-2xl text-base font-bold" onClick={onClose}>{t('gi.gift.back', 'Back to the invitation')}</Button>
        </div>
      )}
    </div>
  );
}
