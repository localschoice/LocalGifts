'use client';

/**
 * Gift Reveal & Invite integration (client brief FINAL V9, 3 Dec 2026, sections 2, 3 and 8): the Invitation card type on Step 2 of the Gift
 * checkout. The approved Invite editor, reused as it is (custom colour by default, own photo, LG backgrounds disabled "Binnenkort"), in three
 * clickable internal tabs: 1 Moment, 2 Voorkant / Front, 3 Uitnodiging / Invitation. No Invite header or bottom navigation, no Wishlist.
 * The draft lives in the checkout form (saved on the checkout intent), so switching tabs or card types never loses anything.
 *
 * Choosing a moment creates the draft at once (no confirmation). Smart defaults (lib/invite/giftInvitation): the business as the place when
 * the Gift has a visit location, and an approved wording for the Gift's category, only on fields the buyer has not touched.
 */
import Link from 'next/link';
import { ArrowRight, LogIn, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useInviteFormats } from '@/hooks/useInvites';
import { InviteMomentPicker } from '@/components/invite/InviteMomentPicker';
import { InviteEditor } from '@/components/invite/InviteEditor';
import { draftForMoment, touchedBy } from '@/lib/invite/giftInvitation';

export const INVITE_TABS = [
  ['moment', 'gi.tab.moment', 'Moment'],
  ['front', 'gi.tab.front', 'Front'],
  ['details', 'gi.tab.invite', 'Invitation'],
];

/**
 * @param props.form / update   checkout form + updateForm (function patches allowed)
 * @param props.gift            the Gift being bought (smart defaults)
 * @param props.signedIn        an invitation is managed in My invitations, so it needs an account
 * @param props.signInHref      back to this exact checkout after signing in
 * @param props.onPreview       Step 2 preview (the Gift Reveal preview with the invitation)
 * @param props.onFinish        "Afronden" -> Step 3 (the page validates again)
 * @param props.onSkip          the existing "Personalisatie overslaan"
 * @param props.finishLabel     Self Receive V3: "Uitnodiging opslaan" (back to Step 3) instead of "Afronden"
 * @param props.onCancel        Self Receive V3: "Annuleren" back to Step 3 (nothing unsaved is kept) instead of the skip link
 */
export function CheckoutInvitationEditor({ form, update, gift, t, locale, senderName, signedIn, signInHref, onPreview, onFinish, onSkip, finishing, errorKey = null, finishLabel = null, onCancel = null }) {
  const formats = useInviteFormats();
  const draft = form.inviteDraft ?? null;
  const step = form.inviteStep ?? (draft ? 'front' : 'moment');
  const setStep = (s) => {
    update({ inviteStep: draft ? s : 'moment', inviteNotice: s !== 'moment' && !draft ? 'gi.error.moment' : null }, { immediate: true });
    if (typeof window !== 'undefined') window.scrollTo?.({ top: 0, behavior: 'smooth' });
  };
  const shownStep = draft ? step : 'moment';

  function selectMoment(key) {
    if (draft?.format_key === key) return;
    const format = (formats.data ?? []).find((f) => f.key === key);
    if (!format) return;
    update((prev) => ({
      inviteDraft: draftForMoment(format, { locale, senderName, previous: prev.inviteDraft, touched: prev.inviteTouched ?? {}, gift, t }),
      inviteNotice: null,
    }), { immediate: true });
  }

  // The editor's own setDraft(fn) runs on the LATEST form (rapid edits never drop each other) and records which suggested fields the buyer
  // changed, so a suggestion is never applied to them again.
  function setDraft(next) {
    update((prev) => {
      const current = prev.inviteDraft;
      const value = typeof next === 'function' ? next(current) : next;
      return { inviteDraft: value, inviteTouched: { ...(prev.inviteTouched ?? {}), ...touchedBy(current, value) } };
    });
  }

  const skip = onCancel ? (
    <button type="button" onClick={onCancel} className="mx-auto block min-h-11 text-[14px] text-navy/70 underline underline-offset-2 hover:text-navy" data-testid="invite-checkout-cancel">
      {t('srv3.cancel', 'Cancel')}
    </button>
  ) : (
    <button type="button" onClick={onSkip} className="mx-auto block min-h-11 text-[14px] text-navy/70 underline underline-offset-2 hover:text-navy" data-testid="card-skip">
      {t('pf.co30.skip', 'Skip personalisation')}
    </button>
  );
  const notice = errorKey || form.inviteNotice;
  const errorLine = notice ? <p className="text-sm font-semibold text-destructive" role="alert" data-testid="invite-editor-error">{t(notice, notice)}</p> : null;

  const footer = (s) => (
    <div className="mt-5 space-y-3" data-testid={`invite-checkout-footer-${s}`}>
      {errorLine}
      {s === 'details' ? (
        <div className="flex gap-2.5">
          <Button variant="outline" className="h-14 min-w-0 flex-1 gap-2 rounded-2xl text-base font-bold" onClick={onPreview} data-testid="invite-checkout-preview">
            <Play className="size-4" aria-hidden="true" />{t('gi.preview', 'Preview')}
          </Button>
          <Button className="h-14 min-w-0 flex-1 gap-2 whitespace-normal rounded-2xl text-center text-base font-bold leading-tight shadow-md" loading={finishing} onClick={onFinish} data-testid="checkout-continue">
            {finishLabel ?? t('gi.finish', 'Continue to Step 3')} {!finishing && <ArrowRight className="size-5" aria-hidden="true" />}
          </Button>
        </div>
      ) : (
        <Button className="h-14 w-full gap-2 rounded-2xl text-base font-bold shadow-md" disabled={s === 'moment' && !draft} onClick={() => setStep(s === 'moment' ? 'front' : 'details')} data-testid="invite-checkout-next">
          {t('gi.next', 'Next')} <ArrowRight className="size-5" aria-hidden="true" />
        </Button>
      )}
      {skip}
    </div>
  );

  return (
    <section className="space-y-4" data-testid="invite-checkout-editor" data-step={shownStep}>
      <div role="tablist" aria-label={t('gi.type.invite', 'Invitation')} className="grid grid-cols-3 border-b border-border">
        {INVITE_TABS.map(([key, labelKey, fallback], i) => {
          const on = shownStep === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setStep(key)}
              className={cn('-mb-px flex h-11 min-w-0 items-center justify-center gap-1 border-b-2 px-1 text-[13.5px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary', on ? 'border-primary font-bold text-navy' : 'border-transparent text-navy/60 hover:text-navy')}
              data-testid={`invite-checkout-tab-${key}`}
            >
              <span className="tabular-nums text-navy/50">{i + 1}.</span><span className="truncate">{t(labelKey, fallback)}</span>
            </button>
          );
        })}
      </div>

      {!signedIn ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-card px-5 py-8 text-center" data-testid="invite-checkout-sign-in">
          <span className="flex size-14 items-center justify-center rounded-full bg-accent"><LogIn className="size-7 text-primary" aria-hidden="true" /></span>
          <p className="text-base font-bold text-navy">{t('gi.signin.title', 'Sign in to add an invitation')}</p>
          <p className="max-w-xs text-sm text-muted-foreground">{t('gi.signin.text', 'You manage the invitation and the responses in My invitations, so you need a LocalGifts account. Your guests do not.')}</p>
          <Button className="mt-1 h-12 rounded-full px-6" render={<Link href={signInHref} data-testid="invite-checkout-sign-in-link" />} nativeButton={false}>{t('gi.signin.button', 'Sign in')}</Button>
          {skip}
        </div>
      ) : shownStep === 'moment' ? (
        <InviteMomentPicker
          formats={formats.data}
          loading={formats.isLoading}
          error={formats.isError}
          onRetry={() => formats.refetch()}
          locale={locale}
          t={t}
          selectedKey={draft?.format_key ?? null}
          onSelect={selectMoment}
          title={t('gi.moment.title', 'Which moment?')}
          text={t('gi.moment.text', 'Choose a moment and make it personal.')}
          footer={footer('moment')}
        />
      ) : (
        <InviteEditor
          draft={draft}
          setDraft={setDraft}
          step={shownStep}
          setStep={setStep}
          t={t}
          locale={locale}
          onPreview={onPreview}
          wishlistState={null}
          hideTabs
          hideWishlist
          footer={footer}
        />
      )}
    </section>
  );
}
