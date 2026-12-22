'use client';

/**
 * checkout.payment (spec §3, screen 008) — TASK 25 Part C. Review-and-pay:
 * gift summary, recipient/delivery summary (read-only, "Edit" back into
 * Personalise — same intent, never a fresh one), buyer email, Pay button.
 *
 * #52 UI alignment (mock pages 27/28, "Controleer je cadeau."): on a phone the
 * screen follows the mock — back/logo/language header, big title, soft gift
 * summary card with thumbnail, buyer email ("Gast"/account tag), a delivery
 * summary row with "Wijzigen", plain price lines with a bold total, the secure
 * payment line, a terms checkbox and a big pay button with a lock. The price
 * lines are the app's REAL ones (Classic/Wrapped card fee, optional video
 * fee) — the mock's service fee / "Wrapped inbegrepen" are NOT used. The
 * desktop two-column layout is unchanged in structure.
 *
 * Payment-method radio selector (desktop only): `mollieClient.payments.
 * create()` (lg.checkout.controller.js) does not accept a `method` param; the
 * real method choice happens on Mollie's own hosted checkout page after
 * redirect. The selector is a COSMETIC match to the desktop mock (local state
 * only, never sent anywhere); on the phone it is dropped, as in the mock,
 * which tells the buyer they pick the method in the next step. Only iDEAL and
 * Card are listed because this Mollie account is only configured for those.
 *
 * "Never trust a client-side total" (§8) — the price shown is the intent's
 * own server-calculated `amount_cents`, never recomputed from the gift
 * fetch or any local arithmetic.
 */
import { DeliveryBatchNote } from '@/components/shared/DeliveryBatchNote';
import { useState, useEffect, useRef, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter, useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { WrappedStoryPlayer } from '@/components/wrapped/WrappedStoryPlayer';
import { useWrappedDraft } from '@/hooks/useWrapped';
import { motion } from 'motion/react';
import { CreditCard, Lock, ShieldCheck, User, Video, AlertCircle, Loader2, Send, Clock3, ChevronLeft, Mail, Play, ChevronRight } from 'lucide-react';
import { lgCustomerApi } from '@/services/customerApi';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { useResumeCheckoutIntent } from '@/hooks/useCheckoutIntent';
import { FlowHeader } from '@/components/customer/FlowHeader';
import { isVoucherGift, VoucherFill } from '@/components/shared/ValueVoucherVisual';
import { resolveGiftImageUrl } from '@/lib/giftVoucherImages';
import { CheckoutGiftSummary } from './CheckoutGiftSummary';
import { UsageConditionsSummary } from '@/components/usage/UsageConditionsSummary';
import { CheckoutPriceBreakdown } from './CheckoutPriceBreakdown';
import { paymentSurchargeCents } from '@/lib/paymentSurcharge';
import { CheckoutStepper } from './CheckoutStepper';
import { isFlow, journeySteps } from '@/lib/constants/purchaseFlow';
import { CustomerLanguageToggle } from '@/components/shared/CustomerLanguageToggle';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { formatEuroFull, formatDateTime } from '@/lib/formatCustomer';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useOccasions } from '@/hooks/useOccasions';
import { track, useTrackOnce } from '@/lib/tracking';
import { RevealPreviewOverlay } from './RevealPreviewOverlay';
import { SelfReceiveReview } from './SelfReceiveReview';
import { SelfReceiveInvitation } from './SelfReceiveInvitation';
import { selfInvitationOf, hasLegacySelfCard, rememberSelfInvitation, forgetSelfInvitation, sampleInvitationDraft } from '@/lib/checkoutSelfInvitation';
import { hydrateDraft, invitationView, CARD_TYPE } from '@/lib/invite/giftInvitation';
import { rememberSkippedCard } from '@/lib/checkoutSkippedCard';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function IdealBadge() {
  return (
    <span className="inline-flex items-center justify-center rounded bg-[#CC0066] px-1.5 py-0.5 text-[11px] font-black tracking-tight text-white shadow-2xs">
      iDEAL
    </span>
  );
}

// Payment methods come from Mollie (`GET /api/lg/checkout/payment-methods`), so the list is always what is really enabled.
const METHOD_FALLBACK_ICON = CreditCard;

function personaliseUrl(giftId, intent) {
  if (!intent) return `/checkout/${giftId}/personalise/now`;
  if (!intent.is_gift) return `/checkout/${giftId}/personalise/self`;
  return `/checkout/${giftId}/personalise/${intent.delivery_mode === 'scheduled' ? 'later' : 'now'}`; // 'share' lives on the 'now' page
}

/** 23 Nov 2026 purchase flow: back into the same journey (the popup choice travels as ?flow=), optionally at one step. */
function editUrl(giftId, intent, step = null) {
  const q = new URLSearchParams();
  if (isFlow(intent?.personalisation_mode)) q.set('flow', intent.personalisation_mode);
  if (step) q.set('step', step);
  const qs = q.toString();
  return `${personaliseUrl(giftId, intent)}${qs ? `?${qs}` : ''}`;
}

/** One flat review row: icon, bold label, value, and a primary-coloured "Wijzigen" link back into Personalise. */
function ReviewRow({ icon: Icon, label, onEdit, editLabel, children }) {
  return (
    <div className="flex items-start gap-3.5 py-3.5">
      <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-bold text-navy">{label}</p>
        <div className="mt-0.5 text-sm text-muted-foreground">{children}</div>
      </div>
      <button
        type="button"
        onClick={onEdit}
        className="min-h-11 shrink-0 rounded px-1 text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        {editLabel}
      </button>
    </div>
  );
}

/** The gift being bought, as the soft summary card of the mock: thumbnail, title, business, "Voor {name}". */
function ReviewGiftCard({ gift, recipientName, t, locale }) {
  if (!gift) return <div className="h-[108px] rounded-2xl bg-muted" aria-hidden="true" />;
  const title = (locale === 'nl' ? gift.title_nl || gift.title_en : gift.title_en || gift.title_nl); // was always English first
  const imageUrl = resolveGiftImageUrl(gift);
  const locationName = gift.location?.name;
  return (
    <div data-testid="review-gift-card" className="flex items-center gap-4 rounded-2xl bg-muted p-3">
      <div className="relative size-[84px] shrink-0 overflow-hidden rounded-2xl bg-background">
        {isVoucherGift(gift) ? (
          <VoucherFill gift={gift} businessName={locationName} />
        ) : imageUrl && (
          <Image src={imageUrl} alt={title} fill sizes="84px" className="object-cover" unoptimized />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 text-lg font-bold leading-tight text-navy">{title}</p>
        {locationName && <p className="mt-0.5 truncate text-[15px] text-muted-foreground">{locationName}</p>}
        {recipientName && <p className="mt-0.5 truncate text-sm font-medium text-primary">{t('checkout.payment.for_name', 'For {name}').replace('{name}', recipientName)}</p>}
      </div>
    </div>
  );
}

export function PaymentScreen() {
  const router = useRouter();
  const { t, locale } = useLocalization();
  const { giftId } = useParams();
  const { data: occasionData } = useOccasions();
  // #65: the buyer's own details are a row with "Wijzigen" like the others; the fields open when they are still empty or wrong.
  const [buyerEditing, setBuyerEditing] = useState(false);
  const { session } = useCustomerAuth();
  const { status, intent: resumedIntent, resume } = useResumeCheckoutIntent(giftId);
  // 30 Nov 2026 (brief 02): saves made on this page itself (Gift Reveal removed, Reveal recipient typed) replace the resumed intent
  const [savedIntent, setSavedIntent] = useState(null);
  const intent = savedIntent && savedIntent.intent_id === resumedIntent?.intent_id ? savedIntent : resumedIntent;

  useEffect(() => {
    resume();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [giftId]);

  const { data: gift, isLoading: giftLoading } = useQuery({
    queryKey: ['checkout-gift', giftId],
    queryFn: () => lgCustomerApi.giftDetail(giftId).then((res) => res.data),
    enabled: !!giftId,
  });

  const [buyerEmail, setBuyerEmail] = useState(null); // null = not yet seeded
  const [buyerName, setBuyerName] = useState(null);
  const [seededFor, setSeededFor] = useState(null);
  // Receive Yourself + Gift Reveal (brief 02): who gets the Reveal by email, typed on this page
  const [revealName, setRevealName] = useState('');
  const [revealEmail, setRevealEmail] = useState('');
  const [revealErrors, setRevealErrors] = useState({});
  const [revealBusy, setRevealBusy] = useState(null); // 'remove' | 'add' while that action runs
  if (intent && intent.intent_id !== seededFor) {
    setBuyerEmail(intent.buyer_email || session?.user?.email || '');
    setBuyerName(intent.buyer_name || session?.user?.user_metadata?.name || session?.user?.user_metadata?.full_name || '');
    setRevealName(intent.reveal_recipient_name ?? '');
    setRevealEmail(intent.reveal_recipient_email ?? '');
    setSeededFor(intent.intent_id);
  }

  // 26 Oct review, item 1: the real list of enabled methods; the choice is sent with the payment. No list (Mollie unreachable) = Mollie's own page asks.
  const { data: methodsData } = useQuery({ queryKey: ['checkout-payment-methods'], queryFn: () => lgCustomerApi.getCheckoutPaymentMethods().then((r) => r.data.methods ?? []), staleTime: 5 * 60 * 1000 });
  const paymentMethods = methodsData ?? [];
  const [pickedMethod, setPickedMethod] = useState(null);
  const method = pickedMethod ?? paymentMethods.find((m) => m.id === 'ideal')?.id ?? paymentMethods[0]?.id ?? null;
  const [emailError, setEmailError] = useState(null);
  const [payError, setPayError] = useState(null);
  const [paying, setPaying] = useState(false);
  // #52 mock (page 27): the buyer agrees to the terms before paying.
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [termsError, setTermsError] = useState(false);
  // Gift Wrapped 2.0: the story that will be paid for, shown again right before paying (the same renderer the recipient gets).
  const [storyOpen, setStoryOpen] = useState(false);
  const [revealOpen, setRevealOpen] = useState(false); // #54: the Gift Reveal preview, playable before payment
  const [exampleOpen, setExampleOpen] = useState(false); // Self Receive V3: the sample invitation ("Bekijk voorbeeld" / the envelope)
  const [inviteBusy, setInviteBusy] = useState(null); // Self Receive V3: 'create' | 'remove' while that action runs
  const [inviteError, setInviteError] = useState(null);
  const { data: wrappedDraft } = useWrappedDraft(intent?.intent_id, intent?.card_style === 'wrapped');
  const submittedRef = useRef(false); // guards against double-tap

  useEffect(() => {
    if (status === 'missing') router.replace(`/checkout/${giftId}/personalise/now`);
  }, [status, giftId, router]);

  // Self Receive checkout V3: the buyer's saved Self Receive invitation, and a pre-V3 Personal card Gift Reveal (which keeps its old block)
  const selfInvite = selfInvitationOf(intent);
  const legacySelfCard = hasLegacySelfCard(intent);
  // The saved Self Receive invitation is also kept for this browser session, so switching to Send as a Gift and back restores it.
  useEffect(() => {
    if (intent?.intent_id && selfInvitationOf(intent)) rememberSelfInvitation(intent.intent_id, intent.invitation_draft);
  }, [intent]);
  const sampleDraft = useMemo(() => sampleInvitationDraft(locale, gift), [locale, gift]);

  // Review #5 - a gift can only be paid once its recipient email was typed twice and confirmed on
  // the Personalise step. Anything else is sent back there.
  const confirmedRecipientEmail = (() => {
    if (!intent?.is_gift) return null;
    try { return sessionStorage.getItem(`lg-recipient-confirm:${intent.intent_id}`); } catch { return null; }
  })();
  // "Share yourself" has no recipient email, so there is nothing to confirm.
  const recipientConfirmed = !intent?.is_gift || intent.delivery_mode === 'share' || ((confirmedRecipientEmail ?? '').trim().toLowerCase() === (intent.recipient_email ?? '').trim().toLowerCase() && !!confirmedRecipientEmail);

  useEffect(() => {
    if (status === 'ready' && intent && !recipientConfirmed) router.replace(`${personaliseUrl(giftId, intent)}?confirm_recipient=1`);
  }, [status, intent, recipientConfirmed, giftId, router]);

  useTrackOnce('payment_step_viewed', { gift_id: giftId }, status === 'ready'); // tracking option B
  if (status === 'missing') return null;

  // One PATCH with the intent's own current values plus `extra` (the endpoint replaces the personalise shape; card fields, sender and the
  // personalisation choice are kept when left out).
  function patchBody(current, extra = {}) {
    return {
      gift_id: giftId,
      is_gift: current.is_gift,
      recipient_name: current.recipient_name,
      recipient_email: current.recipient_email,
      personal_message: current.personal_message,
      video_message_url: current.video_message_url,
      occasion: current.occasion,
      delivery_mode: current.delivery_mode,
      scheduled_at: current.scheduled_at,
      ...extra,
    };
  }
  // Brief 02's Reveal recipient (name + email) only applies to a pre-V3 Personal card Gift Reveal; a V3 Invitation is shared after payment.
  const selfRevealOn = legacySelfCard;
  const revealFieldErrors = () => {
    const errs = {};
    if (!revealName.trim()) errs.name = t('srv.err_name', 'Fill in the name of the person who gets the Gift Reveal.');
    if (!EMAIL_RE.test(revealEmail.trim())) errs.email = t('srv.err_email', 'Enter a valid email address for the Gift Reveal.');
    return errs;
  };
  const revealChanged = (current) => selfRevealOn && (revealName.trim() !== (current.reveal_recipient_name ?? '') || revealEmail.trim().toLowerCase() !== (current.reveal_recipient_email ?? ''));
  // Saved when a field loses focus, so "Bewerken" / "Bekijken" and a reload keep what was typed (an invalid email waits for a valid one).
  async function saveRevealRecipient() {
    if (!intent || !revealChanged(intent)) return;
    const email = revealEmail.trim();
    if (email && !EMAIL_RE.test(email)) return;
    try {
      const res = await lgCustomerApi.updateCheckoutIntent(intent.intent_id, patchBody(intent, { reveal_recipient_name: revealName.trim(), reveal_recipient_email: email }));
      setSavedIntent(res.data);
      setRevealErrors((e) => ({ ...e, save: undefined }));
    } catch {
      setRevealErrors((e) => ({ ...e, save: t('srv.err_save', 'Could not save the Gift Reveal details, please try again.') }));
    }
  }
  // "Verwijderen": back to a purchase without Gift Reveal (the server clears card, message, video and the Reveal recipient). The typed card
  // is kept for this browser session, so "Gift Reveal toevoegen" brings it back.
  async function removeReveal() {
    if (!intent || revealBusy) return;
    setRevealBusy('remove');
    rememberSkippedCard(intent.intent_id, { personalMessage: intent.personal_message ?? '', videoMessageUrl: intent.video_message_url ?? '' });
    try {
      const res = await lgCustomerApi.updateCheckoutIntent(intent.intent_id, patchBody(intent, { personalisation_mode: 'none', card_enabled: false, personal_message: null, video_message_url: null }));
      setSavedIntent(res.data);
      setRevealErrors({});
    } catch {
      setRevealErrors({ save: t('srv.err_save', 'Could not save the Gift Reveal details, please try again.') });
    } finally {
      setRevealBusy(null);
    }
  }
  // Self Receive V3 "Verwijderen": back to the initial invitation block, a purchase without Gift Reveal; Gift, amount and ownership stay.
  // Marked removed for this session too, so switching purchase mode and back never brings it back.
  async function removeInvitation() {
    if (!intent || inviteBusy) return;
    setInviteBusy('remove');
    setInviteError(null);
    try {
      const res = await lgCustomerApi.updateCheckoutIntent(intent.intent_id, patchBody(intent, { personalisation_mode: 'none', card_enabled: false, card_type: null, invitation_draft: null, personal_message: null, video_message_url: null }));
      forgetSelfInvitation(intent.intent_id);
      setSavedIntent(res.data);
    } catch {
      setInviteError(t('srv3.err_remove', 'Could not remove the invitation, please try again.'));
    } finally {
      setInviteBusy(null);
    }
  }
  // "+ Uitnodiging maken" / "Bewerken": the existing invitation editor (Step 2) directly in invitation mode, no card / invitation chooser.
  const selfInviteHref = `/checkout/${giftId}/personalise/self?flow=editor&step=invitation`;

  // "Gift Reveal toevoegen" / "Bewerken": Step 2 (the existing occasion + message editor); its Doorgaan returns to this page.
  const selfEditorHref = (step) => `/checkout/${giftId}/personalise/self?flow=${intent?.personalisation_mode === 'guided' ? 'guided' : 'editor'}&step=${step}`;

  async function handlePay() {
    if (submittedRef.current) return;
    track('pay_clicked', { gift_id: giftId, method }); // tracking option B
    if (!recipientConfirmed) {
      router.push(`${personaliseUrl(giftId, intent)}?confirm_recipient=1`);
      return;
    }
    const email = (buyerEmail || '').trim();
    const name = (buyerName || '').trim();
    if (!email || !EMAIL_RE.test(email)) {
      setEmailError(t('checkout.payment.email_error', 'A valid email address is required'));
      setBuyerEditing(true);
      return;
    }
    setEmailError(null);
    if (selfRevealOn) {
      const errs = revealFieldErrors();
      setRevealErrors(errs);
      if (Object.keys(errs).length) {
        document.getElementById(errs.name ? 'revealRecipientName' : 'revealRecipientEmail')?.focus();
        return;
      }
    }
    if (!termsAccepted) {
      setTermsError(true);
      return;
    }
    setPayError(null);
    submittedRef.current = true;
    setPaying(true);

    try {
      let current = intent;
      if (email !== (intent.buyer_email || '') || name !== (intent.buyer_name || '') || revealChanged(intent)) {
        const res = await lgCustomerApi.updateCheckoutIntent(intent.intent_id, patchBody(intent, {
          buyer_email: email,
          buyer_name: name,
          ...(selfRevealOn ? { reveal_recipient_name: revealName.trim(), reveal_recipient_email: revealEmail.trim() } : {}),
        }));
        current = res.data;
      }

      const payRes = await lgCustomerApi.payCheckoutIntent(current.intent_id, { ...(intent.is_gift ? { recipient_email_confirm: confirmedRecipientEmail } : {}), ...(method ? { method } : {}) });
      if (payRes.data.checkoutUrl) {
        window.location.href = payRes.data.checkoutUrl;
        return;
      }
      const alreadyParam = payRes.data.already_paid ? '&already=1' : '';
      router.push(`/checkout/thank-you?payment_id=${payRes.data.payment_id}${alreadyParam}`);
    } catch (err) {
      submittedRef.current = false;
      setPaying(false);
      const errCode = err.response?.data?.error;
      if (errCode === 'scheduled_at_lapsed') {
        router.push(`${personaliseUrl(giftId, intent)}?lapsed=1`);
        return;
      }
      // Gift Wrapped 2.0: the story changed since it was previewed (price, Together, terms, ...) or must be redone: back to Personalise to confirm it.
      if (errCode === 'story_unavailable') {
        router.push(`${personaliseUrl(giftId, intent)}?wrapped_changed=1&story_unavailable=1`);
        return;
      }
      if (['wrapped_story_changed','wrapped_story_required', 'together_not_available', 'together_terms_required', 'vibe_not_allowed', 'romantic_needs_confirmation', 'video_not_validated'].includes(errCode)) {
        router.push(`${personaliseUrl(giftId, intent)}?wrapped_changed=1`);
        return;
      }
      if (errCode === 'recipient_email_not_confirmed') {
        router.push(`${personaliseUrl(giftId, intent)}?confirm_recipient=1`);
        return;
      }
      if (errCode === 'reveal_recipient_required') {
        setRevealErrors(revealFieldErrors());
        return;
      }
      // V9 (3 Dec 2026): an incomplete Invitation (or no account for it) goes back to the Invitation editor on Step 2
      if (errCode === 'invitation_incomplete' || errCode === 'invitation_account_required') {
        router.push(editUrl(giftId, intent, 'invitation'));
        return;
      }
      if (errCode === 'occasion_required') {
        router.push(`${personaliseUrl(giftId, intent)}?occasion_required=1`);
        return;
      }
      if (errCode === 'payment_already_in_progress') {
        const paymentId = err.response.data.payment_id;
        if (paymentId) {
          router.push(`/checkout/thank-you?payment_id=${paymentId}`);
          return;
        }
      }
      // Mollie Connect (8 Dec 2026): after the switch-over a business without a ready Mollie account cannot be paid (409).
      if (errCode === 'business_payments_unavailable') {
        setPayError(t('checkout.payment.business_unavailable', "This business can't receive payments right now. Please try again later."));
        return;
      }
      setPayError(t('checkout.payment.start_error', 'Payment could not be started, please try again.'));
    }
  }

  const isLoading = giftLoading || status === 'loading' || buyerEmail === null;

  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-5xl space-y-6 px-6 py-8">
        <div className="space-y-2">
          <Skeleton className="h-9 w-64 rounded-lg" />
          <Skeleton className="h-4 w-48 rounded-md" />
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="space-y-5">
            <Skeleton className="h-28 w-full rounded-2xl" />
            <Skeleton className="h-14 w-full rounded-2xl" />
            <Skeleton className="h-40 w-full rounded-3xl" />
          </div>
          <Skeleton className="hidden h-72 w-full rounded-3xl lg:block" />
        </div>
      </div>
    );
  }

  // Self Receive without Gift Reveal has no step before checkout: going back (or "Wijzigen") reopens the Gift page and its popup choice.
  const selfNoReveal = !!intent && !intent.is_gift && intent.personalisation_mode === 'none';
  const giftPageHref = `/gift/${giftId}${intent?.selected_value_cents ? `?amount=${intent.selected_value_cents}` : ''}`;
  const editHref = selfNoReveal ? giftPageHref : editUrl(giftId, intent);
  const changeLabel = t('checkout.payment.change', 'Wijzigen');
  const isWrapped = intent?.is_gift && intent.card_style === 'wrapped';
  const recipientName = intent?.is_gift ? intent.recipient_name : null;
  const cardLabel = intent?.card_style === 'wrapped' ? t('checkout.card.wrapped', 'Wrapped Giftcard') : t('checkout.card.classic', 'Classic Giftcard');
  const hasVideo = !!intent?.video_message_url;
  // PC-01: "Extra betaalkosten" for the picked method, shown before paying; the server recomputes it at the pay step.
  const orderCents = (intent?.amount_cents ?? 0) - (intent?.payment_fee_cents ?? 0);
  const paymentFeeCents = paymentSurchargeCents(paymentMethods.find((m) => m.id === method), orderCents);
  const totalCents = orderCents + paymentFeeCents;
  const payAmount = formatEuroFull(totalCents);

  const payButtonLabel = t('checkout.payment.pay_amount', 'Pay {amount}').replace('{amount}', payAmount);

  // Desktop sidebar button (keeps the iDEAL / card choice of the desktop layout).
  const payButtonContent = (
    <Button
      className="h-12 w-full gap-2 rounded-2xl text-base font-bold shadow-md active:scale-[0.98]"
      loading={paying}
      onClick={handlePay}
      data-testid="pay-button"
    >
      <span>{payButtonLabel}</span>
    </Button>
  );

  // Phone button of the mock: "Betaal EUR x" with a lock on the right; while paying the spinner takes the left slot (same size, same label).
  const payButtonMobile = (
    <Button
      data-testid="pay-button-mobile"
      className="h-14 w-full justify-between rounded-2xl px-6 text-base font-bold shadow-sm active:scale-[0.98] [&>[data-testid=button-spinner]]:hidden"
      loading={paying}
      onClick={handlePay}
    >
      {paying ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <span className="w-5" aria-hidden="true" />}
      <span>{t('checkout.payment.pay_amount', 'Pay {amount}').replace('{amount}', payAmount)}</span>
      <Lock className="size-5" aria-hidden="true" />
    </Button>
  );

  const termsCheckbox = (
    <div>
      <label htmlFor="termsAccepted" className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px] text-navy">
        <input
          id="termsAccepted"
          data-testid="terms-accept"
          type="checkbox"
          checked={termsAccepted}
          onChange={(e) => { setTermsAccepted(e.target.checked); if (e.target.checked) setTermsError(false); }}
          aria-invalid={termsError || undefined}
          className="size-7 shrink-0 cursor-pointer rounded-lg border-border accent-primary"
        />
        <span>
          {t('checkout.payment.terms_prefix', 'I agree to the')}{' '}
          <Link href="/profile/terms" target="_blank" className="font-semibold text-primary underline underline-offset-2">{t('checkout.payment.terms_link', 'terms')}</Link>
        </span>
      </label>
      {termsError && (
        <p role="alert" className="mt-1 flex items-center gap-1 text-xs font-medium text-destructive">
          <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
          <span>{t('checkout.payment.terms_error', 'Please agree to the terms to pay')}</span>
        </p>
      )}
    </div>
  );

  // #65 (19 Nov 2026): ONE "Controleer & betaal" page (approved mock): Gift, then Ontvanger & bezorging / Persoonlijke kaart / Van, each
  // with "Wijzigen" back into the existing edit step (?step=recipient|card keeps every entered value), prices, method, terms, Betaal.
  const recipientHref = editUrl(giftId, intent, 'recipient');
  const cardHref = editUrl(giftId, intent, 'card');
  const occasionHref = editUrl(giftId, intent, 'occasion');
  // V9 (3 Dec 2026): the chosen card type. An Invitation is previewed and summarised instead of the personal card (only one goes in the Gift).
  const inviteDraft = intent?.card_types_available && intent.card_type === CARD_TYPE.INVITATION ? hydrateDraft(intent.invitation_draft) : null;
  const invitationHref = editUrl(giftId, intent, 'invitation');
  const inviteFront = inviteDraft ? inviteDraft.front.lines.map((l) => l.text).filter(Boolean).join(' ').trim() || null : null;
  const flow = intent?.personalisation_mode ?? null;
  const withReveal = flow === 'none' ? false : !!intent?.is_gift || isFlow(flow);
  // The back arrow returns to the previous step of THIS journey (journeySteps): the Message tab when there is a Personalisation step,
  // else the Recipient step (send without Gift Reveal), else the Gift page (Self Receive without Gift Reveal). Was always the Recipient page.
  // Self Receive V3: Step 3 is the first page of Zelf ontvangen, so back is the Gift page (also with a saved invitation).
  const backHref = selfNoReveal || (!intent?.is_gift && selfInvite) ? giftPageHref : withReveal ? cardHref : intent?.is_gift ? recipientHref : editHref;
  const stepperSteps = journeySteps({ isGift: !!intent?.is_gift, flow, t });
  const deliveryLine = !intent?.is_gift
    ? t('giftflow.pay.self_line', 'Saved to your account right after payment')
    : intent.delivery_mode === 'share'
      ? t('checkout.payment.delivery_share', 'You share the gift link yourself after payment')
      : intent.delivery_mode === 'scheduled'
        ? (intent.scheduled_at ? formatDateTime(intent.scheduled_at) : t('checkout.payment.send_later', 'Send later'))
        : t('checkout.payment.delivery_now', 'Emailed to the recipient right after payment');
  const DeliveryIcon = !intent?.is_gift ? User : intent.delivery_mode === 'scheduled' ? Clock3 : Send;
  const occasionRow = intent?.occasion ? occasionData?.occasions?.find((o) => o.value === intent.occasion) : null;
  const occasionLabel = occasionRow ? (locale === 'nl' ? occasionRow.label_nl : occasionRow.label_en) : null;
  const cardOn = intent?.card_enabled !== false;
  // Checkout V7: the optional full Reveal preview needs a personalised Gift Reveal (Wrapped has its own story preview in its row)
  const canPreviewReveal = withReveal && !isWrapped && cardOn;
  const cardQuote = intent?.card_display_name?.trim() || null;
  // Checkout V7 "Gelegenheid & voorkant": the card front's main message (two lines), when the buyer set or kept one
  const frontLine = (intent?.card_copy?.front?.headline ?? []).filter(Boolean).join(' ').trim() || null;
  const buyerOk = EMAIL_RE.test((buyerEmail ?? '').trim());
  // Checkout brief 02 (30 Nov 2026): Zelf ontvangen has its own Step 3 (SelfReceiveReview): the confirmation, the optional Gift Reveal and
  // its recipient, no separate card tile. A self-purchase from before the 23 Nov purchase flow (no flow) keeps the older rows.
  const selfJourney = !!intent && !intent.is_gift && isFlow(flow);
  const showBuyerFields = buyerEditing || !buyerOk;

  return (
    <div className="min-h-screen bg-background pb-10 lg:bg-muted/20 lg:pb-12">
      {storyOpen && wrappedDraft?.story && <WrappedStoryPlayer story={wrappedDraft.story} mode="preview" onClose={() => setStoryOpen(false)} />}
      {intent && withReveal && (
        <RevealPreviewOverlay
          open={revealOpen}
          onClose={() => setRevealOpen(false)}
          onEdit={(kind) => { setRevealOpen(false); router.push(inviteDraft && String(kind).startsWith('invite') ? invitationHref : cardHref); }}
          form={{ recipientName: intent.is_gift ? (intent.recipient_name ?? '') : revealName.trim(), personalMessage: intent.personal_message ?? '', videoMessageUrl: intent.video_message_url ?? '' }}
          gift={gift}
          creditCents={intent.selected_value_cents ?? null}
          occasionRow={occasionRow}
          senderName={intent.sender_name || buyerName || session?.user?.user_metadata?.name || ''}
          locale={locale}
          t={t}
          cardTeaser={inviteDraft
            ? { card_enabled: intent.card_enabled !== false, card_copy: null, personal_message: null, video_message_url: null, invitation: invitationView(inviteDraft) }
            : { card_enabled: intent.card_enabled !== false, card_copy: intent.card_copy ?? null, card_emoji: intent.card_emoji ?? null, card_display_name: intent.card_display_name ?? null }}
        />
      )}
      {selfJourney && !legacySelfCard && (
        <RevealPreviewOverlay
          open={exampleOpen}
          onClose={() => setExampleOpen(false)}
          onEdit={null}
          title={t('srv3.example_title', 'Example invitation')}
          form={{ recipientName: '', personalMessage: '', videoMessageUrl: '' }}
          gift={gift}
          creditCents={intent.selected_value_cents ?? null}
          occasionRow={null}
          senderName={sampleDraft.sender_name}
          locale={locale}
          t={t}
          cardTeaser={{ card_enabled: true, card_copy: null, personal_message: null, video_message_url: null, invitation: invitationView(sampleDraft) }}
        />
      )}
      <FlowHeader className="mx-auto max-w-lg lg:hidden" onBack={() => router.push(backHref)} backLabel={t('pf.back', 'Back')} />
      <div className="relative hidden border-b bg-background lg:block">
        <div className="mx-auto flex h-14 max-w-6xl items-center px-8">
          {stepperSteps.length > 1 && <CheckoutStepper current="payment" steps={stepperSteps} />}
        </div>
        <CustomerLanguageToggle className="absolute right-8 top-1/2 -translate-y-1/2" />
      </div>

      <main className="mx-auto w-full max-w-lg px-6 pb-4 pt-2 lg:max-w-6xl lg:px-8 lg:py-8">
        <div className="mb-5 flex items-center gap-2 lg:mb-4">
          <button
            type="button"
            onClick={() => router.push(backHref)}
            aria-label={t('pf.back', 'Back')}
            data-testid="pay-back"
            className="-ml-1 hidden size-9 shrink-0 items-center justify-center rounded-full text-navy transition hover:bg-muted active:scale-95 lg:flex"
          >
            <ChevronLeft className="size-6" />
          </button>
          <div>
            {stepperSteps.length > 1 && <div className="mb-3 flex justify-center lg:hidden"><CheckoutStepper current="payment" steps={stepperSteps} /></div>}
            {/* Checkout V7 (24 Nov 2026): progress markers only (no "Step 3 of 3" line), then the page's own title + subtitle */}
            <h1 data-testid="pay-title" className="text-[28px] font-extrabold leading-[1.1] tracking-tight text-navy lg:text-[26px] lg:leading-tight">
              {selfJourney ? (
                /* brief 02 mock-up (page 5): "Bijna klaar!" with the red underline under "klaar!" */
                <>{t('srv.title_a', 'Almost')} <span className="underline decoration-primary decoration-[3px] underline-offset-[6px]">{t('srv.title_b', 'done!')}</span></>
              ) : t('pf.pay.title', 'Your gift is almost ready.')}
            </h1>
            <p className="mt-1 text-[15px] text-muted-foreground" data-testid="pay-subtitle">{selfJourney ? t('srv.subtitle', 'Review, check and pay for your gift.') : t('pf.pay.subtitle', 'Preview, review and pay for your gift.')}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
          <div className="min-w-0 space-y-6 lg:rounded-3xl lg:border lg:border-border/80 lg:bg-card lg:p-8 lg:shadow-xs">

            {/* The gift being bought, first (mock); Checkout V7: the Reveal preview sits directly below it, on desktop too. */}
            <ReviewGiftCard gift={gift} recipientName={recipientName} t={t} locale={locale} />

            {/* Checkout V7: the optional full Gift Reveal preview, right below the gift (not a separate step); closing it keeps everything. */}
            {selfJourney && (
              <SelfReceiveReview
                t={t}
                hasReveal={selfRevealOn}
                occasionLabel={inviteDraft ? `${t('gi.pay.row', 'Invitation')}: ${inviteDraft.title || t('gi.pay.untitled', 'Your invitation')}` : occasionLabel}
                frontLine={inviteDraft ? inviteFront : frontLine}
                message={inviteDraft ? inviteDraft.message : intent.personal_message}
                hasVideo={hasVideo}
                onChangePurchase={() => router.push(giftPageHref)}
                onAdd={() => { setRevealBusy('add'); router.push(selfEditorHref('occasion')); }}
                adding={revealBusy === 'add'}
                onPreview={() => setRevealOpen(true)}
                onEdit={() => router.push(selfEditorHref(inviteDraft ? 'invitation' : 'occasion'))}
                onRemove={removeReveal}
                removing={revealBusy === 'remove'}
                revealName={revealName}
                revealEmail={revealEmail}
                onRevealName={(v) => { setRevealName(v); setRevealErrors((e) => ({ ...e, name: undefined })); }}
                onRevealEmail={(v) => { setRevealEmail(v); setRevealErrors((e) => ({ ...e, email: undefined })); }}
                onRevealBlur={saveRevealRecipient}
                errors={revealErrors}
                invitationSlot={legacySelfCard ? null : (
                  <SelfReceiveInvitation
                    t={t}
                    locale={locale}
                    draft={selfInvite}
                    senderName={intent.sender_name || buyerName || ''}
                    onExample={() => setExampleOpen(true)}
                    onCreate={() => { setInviteBusy('create'); router.push(selfInviteHref); }}
                    creating={inviteBusy === 'create'}
                    onPreview={() => setRevealOpen(true)}
                    onEdit={() => router.push(selfInviteHref)}
                    onRemove={removeInvitation}
                    removing={inviteBusy === 'remove'}
                    error={inviteError}
                  />
                )}
              />
            )}

            {canPreviewReveal && !selfJourney && (
              <button
                type="button"
                onClick={() => setRevealOpen(true)}
                className="flex w-full items-center gap-3 rounded-2xl bg-gradient-to-r from-[#fde8ea] to-[#fdf1ee] p-3 text-left ring-1 ring-primary/15 transition-colors hover:from-[#fbdde1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                data-testid="pay-reveal-preview"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- small local illustration */}
                <img src="/reveal/popup-envelope.jpg" alt="" className="h-12 w-16 shrink-0 rounded-lg object-cover" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-[15px] font-extrabold text-navy"><Play className="size-4 shrink-0 text-primary" aria-hidden="true" />{t('pf.pay.preview_reveal', 'Preview Gift Reveal')}</span>
                  <span className="mt-0.5 block text-[12.5px] leading-snug text-navy/70">{t('pf.pay.preview_hint', 'See how the recipient will experience your gift.')}</span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-primary" aria-hidden="true" />
              </button>
            )}

            {/* Gebruik & Contact V2.6: the Gift's usage conditions repeated before payment (read-only, no selection); below the Reveal preview, which stays directly under the gift (Checkout V7) */}
            <UsageConditionsSummary gift={gift} locale={locale} />

            <motion.section initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="divide-y divide-border rounded-2xl border border-border bg-card px-4" data-testid="pay-review">
              {/* Ontvanger & bezorging (a purchase for yourself: "Voor jezelf"); Zelf ontvangen shows its own block above instead */}
              {!selfJourney && <div data-testid="pay-row-recipient">
                <ReviewRow icon={DeliveryIcon} label={intent?.is_gift ? t('pf.pay.row_recipient', 'Recipient & delivery') : isFlow(flow) ? t('pf.pay.self_receive', 'Receive it yourself') : t('giftflow.pay.self', 'For yourself')} onEdit={() => router.push(intent?.is_gift ? recipientHref : selfNoReveal ? giftPageHref : editHref)} editLabel={changeLabel}>
                  {intent?.is_gift && (
                    <p data-testid="review-delivery-title" className="break-words">
                      {intent.recipient_name || '—'}{intent.delivery_mode !== 'share' && intent.recipient_email ? ` · ${intent.recipient_email}` : ''}
                    </p>
                  )}
                  <p data-testid={intent?.is_gift ? `review-delivery-${intent.delivery_mode}` : 'review-delivery-self'}>{deliveryLine}</p>
                  {intent?.is_gift && intent.delivery_mode === 'scheduled' && intent.scheduled_at && <DeliveryBatchNote scheduledAt={intent.scheduled_at} className="mt-2" />}
                </ReviewRow>
              </div>}

              {/* 23 Nov 2026: a purchase without Gift Reveal says so; choosing again happens on the Gift page (its one popup). */}
              {flow === 'none' && !selfJourney && (
                <div data-testid="pay-row-reveal-none">
                  <ReviewRow icon={Mail} label={t('pf.pay.reveal_row', 'Gift Reveal')} onEdit={() => router.push(giftPageHref)} editLabel={changeLabel}>
                    <p data-testid="review-reveal-none">{t('pf.pay.reveal_none', 'Without Gift Reveal')}</p>
                  </ReviewRow>
                </div>
              )}

              {/* Persoonlijke kaart (Wrapped: the story); Self Receive with a Gift Reveal has it too */}
              {withReveal && !selfJourney && (
                <div data-testid="pay-row-card" className="divide-y divide-border">
                  {inviteDraft && cardOn && !isWrapped ? (
                    <div data-testid="pay-row-invitation">
                      <ReviewRow icon={Mail} label={t('gi.pay.row', 'Invitation')} onEdit={() => router.push(invitationHref)} editLabel={changeLabel}>
                        <p className="truncate" data-testid="review-invitation-title">{inviteDraft.title || t('gi.pay.untitled', 'Your invitation')}</p>
                        {inviteFront && <p className="truncate" data-testid="review-invitation-front">“{inviteFront}”</p>}
                        {(inviteDraft.place_name || inviteDraft.address) && <p className="truncate" data-testid="review-invitation-place">{inviteDraft.place_name || inviteDraft.address}</p>}
                      </ReviewRow>
                    </div>
                  ) : isWrapped || !cardOn ? (
                    <ReviewRow icon={Mail} label={isWrapped ? cardLabel : t('giftflow.pay.card', 'Personal card')} onEdit={() => router.push(cardHref)} editLabel={changeLabel}>
                      {isWrapped ? (
                        <button type="button" onClick={() => setStoryOpen(true)} data-testid="review-wrapped-preview" className="min-h-11 text-sm font-bold text-primary hover:underline">{t('wrapped.preview_again', 'Watch the story again')}</button>
                      ) : (
                        <p data-testid="review-card-state">{t('giftflow.pay.card_none', 'No personal card')}</p>
                      )}
                    </ReviewRow>
                  ) : (
                    <>
                      {/* Checkout V7 (client 25 Nov 2026): the card as two rows, each opening its own editor tab. */}
                      <div data-testid="pay-row-occasion">
                        <ReviewRow icon={Mail} label={t('pf.pay.row_occasion', 'Occasion & front')} onEdit={() => router.push(occasionHref)} editLabel={changeLabel}>
                          <p data-testid="review-occasion">{occasionLabel ?? '—'}</p>
                          {frontLine && <p className="truncate" data-testid="review-front">“{frontLine}”</p>}
                        </ReviewRow>
                      </div>
                      <div data-testid="pay-row-message">
                        <ReviewRow icon={User} label={t('pf.pay.row_message', 'Personal message')} onEdit={() => router.push(cardHref)} editLabel={changeLabel}>
                          {cardQuote && <p data-testid="review-card-name" className="truncate">{t('pf.card.for', 'For')} {cardQuote}</p>}
                          {intent.personal_message && <p className="line-clamp-2 whitespace-pre-wrap" data-testid="review-message">{intent.personal_message}</p>}
                          {hasVideo && <p className="mt-0.5 inline-flex items-center gap-1" data-testid="review-video"><Video className="size-3.5" aria-hidden="true" />{t('giftflow.pay.with_video', 'With video message')}</p>}
                        </ReviewRow>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Van: the buyer (guest purchase supported) */}
              <div data-testid="pay-row-from">
                {showBuyerFields ? (
                  <div className="space-y-4 py-3.5">
                    <div className="flex items-center gap-3.5">
                      <User className="size-5 shrink-0 text-primary" aria-hidden="true" />
                      <p className="flex-1 text-[15px] font-bold text-navy">{selfJourney ? t('srv3.details', 'Your details') : t('giftflow.pay.from', 'From')}</p>
                      <span className="text-[13px] font-bold text-primary">{session ? t('checkout.payment.account', 'Account') : t('checkout.payment.guest', 'Guest')}</span>
                    </div>
                    <div>
                      <label htmlFor="buyerEmail" className="mb-1.5 block text-[13px] text-muted-foreground">
                        {t('checkout.payment.email_label', 'Your email address')} <span className="text-destructive">*</span>
                      </label>
                      <Input
                        id="buyerEmail"
                        type="email"
                        value={buyerEmail ?? ''}
                        onChange={(e) => { setBuyerEmail(e.target.value); setEmailError(null); }}
                        placeholder={t('checkout.payment.email_placeholder', 'you@example.com')}
                        className="h-12 rounded-2xl bg-background px-4 text-base"
                      />
                      {emailError && (
                        <p className="flex items-center gap-1 pt-1 text-xs font-medium text-destructive" aria-live="polite">
                          <AlertCircle className="size-3.5 shrink-0" />
                          <span>{emailError}</span>
                        </p>
                      )}
                      <p className="mt-1.5 text-[13px] text-muted-foreground">{t('checkout.payment.receipt_notice', 'Waar we je betaalbevestiging & bon naartoe sturen')}</p>
                    </div>
                    <div>
                      <label htmlFor="buyerName" className="mb-1.5 block text-[13px] text-muted-foreground">{t('checkout.payment.your_name', 'Your name (optional)')}</label>
                      <Input
                        id="buyerName"
                        type="text"
                        value={buyerName ?? ''}
                        onChange={(e) => setBuyerName(e.target.value)}
                        placeholder={t('checkout.payment.name_placeholder', 'bijv. Alex Smith')}
                        className="h-12 rounded-2xl bg-background px-4 text-base"
                      />
                    </div>
                    {buyerOk && (
                      <button type="button" onClick={() => setBuyerEditing(false)} data-testid="pay-from-done" className="min-h-11 text-sm font-semibold text-primary hover:underline">{t('giftflow.pay.done', 'Done')}</button>
                    )}
                  </div>
                ) : (
                  <ReviewRow icon={User} label={selfJourney ? t('srv3.details', 'Your details') : t('giftflow.pay.from', 'From')} onEdit={() => setBuyerEditing(true)} editLabel={changeLabel}>
                    <p className="break-words" data-testid="pay-from-summary">
                      {(buyerName || '').trim() || t('giftflow.pay.you', 'You')}{!session ? ` (${t('giftflow.pay.guest_payment', 'guest payment')})` : ''} · {(buyerEmail || '').trim()}
                    </p>
                  </ReviewRow>
                )}
              </div>
            </motion.section>

            {/* Price lines on mobile (desktop shows them in the sidebar) */}
            <div className="lg:hidden">
              <CheckoutPriceBreakdown intent={intent} t={t} paymentFeeCents={paymentFeeCents} totalCents={totalCents} />
            </div>

            {/* Payment methods Mollie has enabled (all screen sizes). */}
            {paymentMethods.length > 0 && (
            <motion.section initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="space-y-3" data-testid="payment-methods">
              <h2 className="text-base font-bold text-navy">{t('checkout.payment.method', 'Payment method')}</h2>
              <div role="radiogroup" aria-label={t('checkout.payment.method', 'Payment method')} className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
                {paymentMethods.map((m) => {
                  const isSelected = method === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      data-testid={`payment-method-${m.id}`}
                      onClick={() => setPickedMethod(m.id)}
                      className={`flex min-h-14 w-full items-center gap-3.5 px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary ${isSelected ? 'bg-accent/60' : 'hover:bg-muted/40'}`}
                    >
                      <span className={`flex size-5 shrink-0 items-center justify-center rounded-full border-2 ${isSelected ? 'border-primary' : 'border-muted-foreground/40'}`}>
                        {isSelected && <span className="size-2.5 rounded-full bg-primary" />}
                      </span>
                      {m.image ? <img src={m.image} alt="" className="size-7 shrink-0 object-contain" /> : <METHOD_FALLBACK_ICON className="size-5 shrink-0 text-navy/70" />}
                      <span className="text-[15px] font-semibold text-navy">{m.description}</span>
                    </button>
                  );
                })}
              </div>
            </motion.section>
            )}

            {/* Payment error message banner */}
            <div aria-live="assertive">
              {payError && (
                <div role="alert" className="flex items-center gap-2 rounded-xl bg-destructive/10 p-4 text-xs font-semibold text-destructive">
                  <AlertCircle className="size-4 shrink-0" />
                  <span>{payError}</span>
                </div>
              )}
            </div>

            <div className="flex items-start gap-3">
              <Lock className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <p className="text-[15px] font-bold text-navy">{t('checkout.payment.secure_mollie', 'Veilig betalen via Mollie')}</p>
                <p className={`mt-0.5 text-sm text-muted-foreground lg:hidden ${paymentMethods.length ? 'hidden' : ''}`}>{t('checkout.payment.secure_hint', 'You choose your payment method in the next step.')}</p>
              </div>
            </div>

            {termsCheckbox}

            {/* Phone pay button (mock: big, lock on the right) */}
            <div className="lg:hidden">{payButtonMobile}</div>
          </div>

          {/* Desktop Sidebar: Sticky Order Summary & Payment Button */}
          <div className="hidden lg:block">
            <div className="sticky top-24 space-y-4">
              <div className="space-y-5 rounded-3xl border border-border/80 bg-card p-6 shadow-xs">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('checkout.personalise.order_summary', 'Besteloverzicht')}</h3>
                <CheckoutGiftSummary gift={gift} priceOverrideCents={intent?.gift_amount_cents ?? intent?.amount_cents} creditValueCents={intent?.selected_value_cents} />
                <div className="border-t border-border pt-4">
                  <CheckoutPriceBreakdown intent={intent} t={t} paymentFeeCents={paymentFeeCents} totalCents={totalCents} />
                </div>

                <div aria-live="assertive">
                  {payError && (
                    <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">{payError}</p>
                  )}
                </div>

                {payButtonContent}

                <div className="flex items-center justify-center gap-1.5 pt-1 text-[11px] text-muted-foreground">
                  <ShieldCheck className="size-3.5 shrink-0 text-primary" />
                  <span>{t('checkout.payment.secure_notice', 'Veilig betalen · Geen account nodig')}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
