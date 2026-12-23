'use client';

/**
 * LocalGifts for Kids, Gift page actions (brief P06 + client decision 10 Dec, point 6). Replaces the regular purchase pair in Kids:
 *   "Dit wil ik graag!"          the existing Wishlist toggle (same record as the regular gift box), on the same page with a short toast
 *                                 and Undo; tapping again removes it. Signed out: the existing sign-in, then back to this Kids page.
 *   "Iemand hiermee verrassen"   a small sheet with the two choices of the client decision:
 *       "Bewaar voor later"           a draft on this device only (lib/kids/surpriseDrafts.js; child profiles come in phase 2);
 *       "Ga verder met een volwassene" the regular checkout (Cadeau versturen) with this Gift and amount. Checkout is outside the Kids
 *                                     world, so it opens in the regular LocalGifts design, and it needs a signed-in adult account to pay.
 *   "Cadeau geven" (for parents)  the regular Gift page with its full purchase choices (Zelf ontvangen / Cadeau versturen, fees).
 * The checkout and the regular Gift page are opened with the plain router on purpose: they belong to the regular world.
 */
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Heart, Gift as GiftIcon, X, Clock, ArrowRight } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetTitle } from '@/components/ui/sheet';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useGiftWish } from '@/hooks/useWishlist';
import { saveSurpriseDraft } from '@/lib/kids/surpriseDrafts';
import { toKidsHref } from '@/lib/kids/world';

const btn = 'flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-4 text-[15px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50';

/**
 * @param gift            the Gift (Kids projection)
 * @param amountCents     the chosen amount of a Value Gift (null for an Offer)
 * @param checkoutQuery   the regular checkout query (amount, delivery postcode), '' when none
 * @param canCheckout     false while a Value Gift has no amount or a delivery postcode is missing: the adult then finishes on the regular page
 * @param unavailable     the Gift cannot be bought right now (wish can still be removed)
 */
export function KidsGiftActions({ gift, amountCents = null, checkoutQuery = '', canCheckout = true, unavailable = false }) {
  const { t } = useLocalization();
  const router = useRouter();
  const [surpriseOpen, setSurpriseOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const regularGiftPath = `/gift/${gift.id}${amountCents ? `?amount=${amountCents}` : ''}`;
  const { isWished, toggle, pending } = useGiftWish(gift, {
    addedText: t('kids.gift.saved_toast', 'Added to your wish list!'),
    removedText: t('kids.gift.removed_toast', 'Removed from your wish list.'),
    undoLabel: t('kids.common.undo', 'Undo'),
    signInPath: toKidsHref(regularGiftPath),
  });

  function saveForLater() {
    const saved = saveSurpriseDraft({ giftId: gift.id, amountCents });
    setSurpriseOpen(false);
    if (saved) toast.success(t('kids.state.draft_saved', 'Your idea is saved!'), { description: t('kidsp.surprise.saved_hint', 'Saved on this device.') });
    else toast.error(t('kids.common.error', 'Something went wrong. Let’s try again.'));
  }

  function continueWithAdult() {
    setLeaving(true);
    const q = new URLSearchParams(checkoutQuery.replace(/^\?/, ''));
    q.set('flow', 'editor');
    router.push(canCheckout ? `/checkout/${gift.id}/personalise/now?${q.toString()}` : regularGiftPath);
  }

  return (
    <div className="space-y-2" data-testid="kids-gift-actions">
      {unavailable && <p role="status" className="text-center text-sm font-semibold text-foreground" data-testid="kids-gift-unavailable">{t('kids.gift.unavailable', "This gift isn't available right now.")}</p>}
      <button
        type="button"
        onClick={toggle}
        disabled={pending || (!isWished && unavailable)}
        aria-pressed={isWished}
        data-testid="kids-gift-wish"
        className={`${btn} ${isWished ? 'border-2 border-primary bg-accent text-accent-foreground' : 'bg-primary text-primary-foreground hover:bg-primary/90'}`}
      >
        <Heart className={`size-5 ${isWished ? 'fill-current' : ''}`} aria-hidden="true" />
        {isWished ? t('kids.gift.saved', 'On my wish list') : t('kids.gift.wish', "I'd love this!")}
      </button>
      <button
        type="button"
        onClick={() => setSurpriseOpen(true)}
        disabled={unavailable}
        data-testid="kids-gift-surprise"
        className={`${btn} border-2 border-primary bg-background text-foreground hover:bg-accent`}
      >
        <GiftIcon className="size-5 text-primary" aria-hidden="true" />
        {t('kids.gift.give', 'Surprise someone with this')}
      </button>
      {!unavailable && (
        <p className="pt-0.5 text-center text-xs text-muted-foreground">
          {t('kids.common.parent', 'For parents and carers')}:{' '}
          <button type="button" onClick={() => router.push(regularGiftPath)} className="min-h-6 font-bold text-[var(--primary-text)] underline underline-offset-2" data-testid="kids-gift-adult">
            {t('kids.gift.buy_adult', 'Give this gift')}
          </button>
        </p>
      )}

      <Sheet open={surpriseOpen} onOpenChange={setSurpriseOpen}>
        <SheetContent className="theme-kids" data-testid="kids-surprise-sheet">
          <SheetHeader>
            <SheetTitle className="text-lg font-extrabold text-foreground">{t('kids.give.prepare', 'Make your surprise')}</SheetTitle>
            <button type="button" onClick={() => setSurpriseOpen(false)} aria-label={t('kids.common.close', 'Close')} className="flex size-11 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <X className="size-5" aria-hidden="true" />
            </button>
          </SheetHeader>
          <SheetBody className="space-y-3 px-5 pb-6">
            <p className="text-sm leading-snug text-muted-foreground">{t('kidsp.surprise.body', 'Save your idea for later, or continue with an adult. Paying is always done by an adult.')}</p>
            <button type="button" onClick={continueWithAdult} disabled={leaving} data-testid="kids-surprise-adult" className={`${btn} bg-primary text-primary-foreground hover:bg-primary/90`}>
              {t('kidsp.surprise.adult', 'Continue with an adult')} <ArrowRight className="size-4" aria-hidden="true" />
            </button>
            <button type="button" onClick={saveForLater} data-testid="kids-surprise-later" className={`${btn} border-2 border-primary bg-background text-foreground hover:bg-accent`}>
              <Clock className="size-4 text-primary" aria-hidden="true" /> {t('kids.give.later', 'Save for later')}
            </button>
          </SheetBody>
        </SheetContent>
      </Sheet>
    </div>
  );
}
