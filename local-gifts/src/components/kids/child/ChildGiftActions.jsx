'use client';

/**
 * LocalGifts for Kids phase 2 - P06 Gift page actions in child mode (replaces the phase-1 adult actions while a child session is active).
 *   Ordinary discovery: primary "Dit wil ik graag!" toggles the Gift on the child's own wish list (idempotent on the server, same screen,
 *     short toast with Undo, tap again removes); secondary "Iemand hiermee verrassen" opens the surprise sheet.
 *   Give context (?intent=give, e.g. from My creations): primary "Maak jouw verrassing", secondary the wish toggle.
 *   Surprise sheet (client decision 6): "Bewaar voor later" saves a server draft for this child (or updates the draft it was opened from,
 *     ?draft=<id>); "Ga verder met een volwassene" saves the same draft and opens the parent gate (checkout_draft). The adult then reaches
 *     the regular Gift page in the regular design and pays there; nothing is ordered or paid from child mode.
 * Local drafts saved on this device before child mode are moved into the child's drafts on first load (useMigrateLocalDrafts).
 */
import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { Heart, Gift as GiftIcon, X, Clock, ArrowRight } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetTitle } from '@/components/ui/sheet';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useChildWishes, useChildListToggle, useSaveChildDraft, useMigrateLocalDrafts } from '@/hooks/useKidsChild';
import { useParentGate } from '@/components/kids/ParentGate';

const btn = 'flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-4 text-[15px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50';
const primary = `${btn} bg-primary text-primary-foreground hover:bg-primary/90`;
const secondary = `${btn} border-2 border-primary bg-background text-foreground hover:bg-accent`;

export function ChildGiftActions({ gift, amountCents = null, unavailable = false }) {
  const { t } = useLocalization();
  const searchParams = useSearchParams();
  const giveIntent = searchParams.get('intent') === 'give';
  const fromDraft = searchParams.get('draft');
  const gate = useParentGate();
  useMigrateLocalDrafts();
  const wishes = useChildWishes();
  const { run, pendingIds } = useChildListToggle('wishes');
  const saveDraft = useSaveChildDraft();
  const [surpriseOpen, setSurpriseOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const isWished = (wishes.data ?? []).some((w) => w.id === gift.id);
  const wishPending = pendingIds.has(gift.id) || wishes.isLoading;

  const toggleWish = () => run(gift.id, !isWished, {
    item: { ...gift, available: true },
    addedText: t('kids.gift.saved_toast', 'Added to your wish list!'),
    removedText: t('kids.gift.removed_toast', 'Removed from your wish list.'),
  });

  async function save() {
    setSaving(true);
    try {
      return await saveDraft({ giftId: gift.id, amountCents, draftId: fromDraft });
    } finally {
      setSaving(false);
    }
  }

  async function saveForLater() {
    const draft = await save();
    if (!draft) return;
    setSurpriseOpen(false);
    toast.success(t('kids.state.draft_saved', 'Your idea is saved!'), { description: t('kidsc.surprise.saved_hint', "You'll find it in My creations.") });
  }

  async function continueWithAdult() {
    const draft = await save();
    if (!draft?.id) return;
    setSurpriseOpen(false);
    gate.request({ action: 'checkout_draft', objectId: draft.id });
  }

  const wishButton = (cls) => (
    <button
      type="button"
      onClick={toggleWish}
      disabled={wishPending || (!isWished && unavailable)}
      aria-pressed={isWished}
      data-testid="kids-gift-wish"
      className={isWished ? `${btn} border-2 border-primary bg-accent text-accent-foreground` : cls}
    >
      <Heart className={`size-5 ${isWished ? 'fill-current' : ''}`} aria-hidden="true" />
      {isWished ? t('kids.gift.saved', 'On my wish list') : t('kids.gift.wish', "I'd love this!")}
    </button>
  );
  const surpriseButton = (cls, label) => (
    <button type="button" onClick={() => setSurpriseOpen(true)} disabled={unavailable} data-testid="kids-gift-surprise" className={cls}>
      <GiftIcon className={`size-5 ${cls === primary ? '' : 'text-primary'}`} aria-hidden="true" />
      {label}
    </button>
  );

  return (
    <div className="space-y-2" data-testid="kids-gift-actions" data-child-mode="" data-intent={giveIntent ? 'give' : 'discover'}>
      {unavailable && <p role="status" className="text-center text-sm font-semibold text-foreground" data-testid="kids-gift-unavailable">{t('kids.gift.unavailable', "This gift isn't available right now.")}</p>}
      {giveIntent ? (
        <>
          {surpriseButton(primary, t('kids.give.prepare', 'Make your surprise'))}
          {wishButton(secondary)}
        </>
      ) : (
        <>
          {wishButton(primary)}
          {surpriseButton(secondary, t('kids.gift.give', 'Surprise someone with this'))}
        </>
      )}

      <Sheet open={surpriseOpen} onOpenChange={setSurpriseOpen}>
        <SheetContent className="theme-kids" data-testid="kids-surprise-sheet">
          <SheetHeader>
            <SheetTitle className="text-lg font-extrabold text-foreground">{t('kids.give.ready', 'Your surprise is ready!')}</SheetTitle>
            <button type="button" onClick={() => setSurpriseOpen(false)} aria-label={t('kids.common.close', 'Close')} className="flex size-11 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <X className="size-5" aria-hidden="true" />
            </button>
          </SheetHeader>
          <SheetBody className="space-y-3 px-5 pb-6">
            <p className="text-sm leading-snug text-muted-foreground">{t('kids.parent.body', 'Ask your parent or carer to help you.')}</p>
            <button type="button" onClick={continueWithAdult} disabled={saving} data-testid="kids-surprise-adult" className={primary}>
              {t('kids.parent.continue', 'Continue with a grown-up')} <ArrowRight className="size-4" aria-hidden="true" />
            </button>
            <button type="button" onClick={saveForLater} disabled={saving} data-testid="kids-surprise-later" className={secondary}>
              <Clock className="size-4 text-primary" aria-hidden="true" /> {t('kids.give.later', 'Save for later')}
            </button>
          </SheetBody>
        </SheetContent>
      </Sheet>
    </div>
  );
}
