'use client';

/**
 * checkout.personalise.now / .later / .self (spec §3, screens 005-007) —
 * TASK 25 Part B. ONE real screen, not three — checked the actual mocks,
 * not assumed from the route table: 005/006/007 are one continuous screen
 * with two independent in-page toggles ("Who is this Gift for?" / "When
 * should we send it?"), not three pages a user navigates between. The
 * three routes (`/checkout/[giftId]/personalise/now|later|self`) still
 * exist — customerRoutes.js's own distinct screen IDs need them, and a
 * direct/shared link into a specific mode must work — but switching modes
 * IN PAGE only shallow-syncs the URL (`router.replace`, no scroll/remount)
 * rather than doing a hard navigation between them.
 *
 * The fix for the confirmed TASK 17 bug this backend redesign exists for:
 * ONE CheckoutIntent is created on first load of this screen for this gift
 * (usePersonaliseIntent, resumed from sessionStorage if this browsing
 * session already started one) — every mode change PATCHes that SAME
 * intent, never creates a second one. See useCheckoutIntent.js's own header
 * comment for the full sessionStorage-vs-URL reasoning.
 *
 * VALUE RULE (spec's own repeated emphasis): no partial-redemption toggle,
 * no separate "credit value"/"selling price" input — was already true at
 * Gift Detail, stays true here; this screen never shows either.
 */
import { DeliveryBatchNote } from '@/components/shared/DeliveryBatchNote';
import { useState, useEffect, useMemo, useRef, Suspense } from 'react';
import { useRouter, useSearchParams, useParams } from 'next/navigation';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { Link2, Users, Mail, Sparkles, ArrowRight, Lock, ChevronLeft, Eye, X, Calendar, CalendarDays, Clock, Check, ChevronRight, Send, User } from 'lucide-react';
import { lgCustomerApi } from '@/services/customerApi';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { usePersonaliseIntent } from '@/hooks/useCheckoutIntent';
import { useGiveStore } from '@/stores/giveStore';
import { useGiveTaxonomy } from '@/hooks/useGive';
import { GiveTaxonomyIcon } from '@/lib/giveIcons';
import { FlowHeader } from '@/components/customer/FlowHeader';
import { CheckoutGiftSummary } from './CheckoutGiftSummary';
import { CheckoutPriceBreakdown } from './CheckoutPriceBreakdown';
import { CheckoutStepper } from './CheckoutStepper';
import { CardEditor } from './CardEditor';
import { resolveCardState, cardSnapshot, frontOf, SELF_SETS } from '@/lib/reveal/cardCopy';
import { CustomerLanguageToggle } from '@/components/shared/CustomerLanguageToggle';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { VideoMessageUpload } from './VideoMessageUpload';
import { GiftCardPreview } from './GiftCardPreview';
import { useCalendarContextStore, calendarMomentPayload } from '@/stores/calendarContextStore';
import { useOccasions } from '@/hooks/useOccasions';
import { OccasionPicker } from './OccasionPicker';
import { RevealPreviewOverlay } from './RevealPreviewOverlay';
import { isFlow, journeySteps } from '@/lib/constants/purchaseFlow';
import { useGive3Store } from '@/stores/give3Store';
import { revealKeyFromGive } from '@/lib/revealOccasionFromGive';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetFooter, SheetTitle } from '@/components/ui/sheet';
import { useLocalization } from '@/providers/LocalizationProvider';
import { DatePickerRow, TimePickerRow } from '@/components/shared/SchedulePickers';
import { CardStyleChoice } from './CardStyleChoice';
import { WrappedPersonalise } from './WrappedPersonalise';
import { LG_WRAPPED } from '@/lib/featureFlags';
import { maxScheduleDate } from '@/lib/scheduleLimits';
import { WrappedStoryPlayer } from '@/components/wrapped/WrappedStoryPlayer';
import { useWrappedEnabled, useWrappedVibes, useWrappedDraft } from '@/hooks/useWrapped';
import { amsterdamLocalToUtcIso, utcIsoToAmsterdamParts, formatScheduleLabel } from '@/lib/formatCustomer';
import { cn } from '@/lib/utils';
import { useTrackOnce } from '@/lib/tracking';
import { skippedCardKey, rememberSkippedCard } from '@/lib/checkoutSkippedCard';
import { CardTypeChooser } from './CardTypeChooser';
import { CheckoutInvitationEditor } from './CheckoutInvitationEditor';
import { CARD_TYPE, hydrateDraft, draftPayload, invitationView } from '@/lib/invite/giftInvitation';
import { validateDraft } from '@/lib/invite/model';
import { draftScopeOf, hasLegacySelfCard, readSelfInvitation, rememberSelfInvitation } from '@/lib/checkoutSelfInvitation';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Review #5 - the recipient email is typed TWICE (pasting into the confirmation field is blocked) and the
// buyer ticks "I've checked these details" before payment. The confirmed address is remembered for this
// checkout only (sessionStorage); the Payment step refuses to pay a gift without it, and the server
// re-checks it on the pay call.
export const recipientConfirmKey = (intentId) => `lg-recipient-confirm:${intentId}`;
const normEmail = (v) => (v ?? '').trim().toLowerCase();
function readRecipientConfirmation(intent) {
  try { return sessionStorage.getItem(recipientConfirmKey(intent.intent_id)); } catch { return null; }
}
const PATCH_DEBOUNCE_MS = 500;

// The 6 occasion options as a compact 3×2 card grid (client brief). Values
// are the literal strings `lib/email.js`'s occasion→banner-text mapping
// matches against (BACKEND/db/migrations/137_give_taxonomy.sql's own
// `label_en` for the Give taxonomy's 'occasion' group items — not a
// coincidence: these are the SAME 6 occasions Give already has, deliberately
// reused rather than inventing a second occasion list) — "Other occasion"
// deliberately has no match there, so it always falls through to Give's
// generic banner text, per this task's own explicit rule.
const OCCASION_OPTIONS = [
  { value: 'Birthday', icon: 'gift', labelKey: 'checkout.personalise.occasion_birthday', fallback: 'Birthday' },
  { value: 'Thank you', icon: 'heart', labelKey: 'checkout.personalise.occasion_thankyou', fallback: 'Thank you' },
  { value: 'Congratulations', icon: 'sparkles', labelKey: 'checkout.personalise.occasion_congrats', fallback: 'Congratulations' },
  { value: 'Get well', icon: 'plus', labelKey: 'checkout.personalise.occasion_getwell', fallback: 'Get well' },
  { value: 'Just because', icon: 'heart', labelKey: 'checkout.personalise.occasion_justbecause', fallback: 'Just because' },
  { value: 'Other occasion', icon: 'help-circle', labelKey: 'checkout.personalise.occasion_other', fallback: 'Other occasion' },
];

function urlFor(giftId, forWhom, sendWhen, flow = null) {
  const mode = forWhom === 'myself' ? 'self' : sendWhen === 'later' ? 'later' : 'now';
  return `/checkout/${giftId}/personalise/${mode}${isFlow(flow) ? `?flow=${flow}` : ''}`;
}

// 23 Nov 2026 purchase flow: does this purchase carry a Gift Reveal (card, message, video, occasion)? A gift to someone else always did
// (unless "without Gift Reveal" was chosen); Self Receive does when a personalisation was chosen in the popup.
const hasReveal = (form) => (form.flow === 'none' ? false : form.forWhom === 'someone' || isFlow(form.flow));
// V9 (3 Dec 2026): the Invitation card type (only once migration 265 is live; a Wrapped gift has its own story instead).
const isInvitation = (f) => !!f?.cardTypesAvailable && f.cardType === CARD_TYPE.INVITATION && f.cardStyle !== 'wrapped';
// Self Receive checkout V3: the buyer is in the invitation editor opened from Step 3 (not the automatic hop back to Step 3).
const selfInviteEditing = (f) => !!f?.selfInvite && f.forWhom === 'myself' && isFlow(f.flow) && f.flow !== 'none' && !f.autoCheckout;

/**
 * Combines the two <input type="date"/"time"> values into an ISO string, or
 * null if either is missing/invalid. TASK 34, TIME-01 fix — was
 * `new Date(\`${date}T${time}:00\`)`, which interprets the input in the
 * BROWSER's own local timezone, not necessarily Europe/Amsterdam (spec
 * §20.4's explicit requirement) — see `amsterdamLocalToUtcIso`'s own doc
 * comment in `formatCustomer.js` for the real, live-confirmed bug this
 * fixes.
 */
function combineScheduledAt(date, time) {
  return amsterdamLocalToUtcIso(date, time);
}

function buildPayload(form, locale, relationship = null, calendarMoment = {}) {
  const isGift = form.forWhom === 'someone';
  // Real bug found live (client-reported): clicking "Send later" alone
  // fires an IMMEDIATE PATCH (see its onClick's `{ immediate: true }`),
  // before the user has picked a date/time yet — `scheduledAt` below is
  // still null at that point. Sending `delivery_mode: 'scheduled'` together
  // with a null `scheduled_at` violates the DB's own
  // `lg_checkout_intents_scheduled_needs_time` CHECK constraint (migration
  // 128), which correctly requires the two to agree — so that very first
  // PATCH always failed with a raw constraint-violation error, before the
  // user ever got a chance to fill in a date/time. Fixed by only actually
  // switching `delivery_mode` to 'scheduled' once a real `scheduled_at` is
  // resolvable; until then it stays 'now' server-side (harmless — the
  // intent isn't finalized until payment, and `payCheckoutIntent`'s own
  // `scheduled_at_lapsed` guard already re-checks this before charging
  // regardless). `form.sendWhen` itself is untouched, so the UI (which date/
  // time inputs are shown) still reflects the user's toggle immediately.
  const scheduledAt = isGift && form.sendWhen === 'later'
    ? combineScheduledAt(form.scheduledDate, form.scheduledTime)
    : null;
  return {
    is_gift: isGift,
    recipient_name: isGift ? form.recipientName : null,
    // 'share': the buyer hands the Gift link over themselves, so there is no recipient email.
    recipient_email: isGift && form.sendWhen !== 'share' ? form.recipientEmail : null,
    card_style: isGift && LG_WRAPPED ? (form.cardStyle || 'classic') : 'classic', // Wrapped is for a gift to someone else, and only while the flag is on
    // Gift Reveal V10: the 15 greeting-card designs are replaced by the Reveal, so no card is chosen here any more. A classic gift sends
    // card_template_id: null so an intent resumed from before this change does not keep (and freeze) a stale card.
    ...(isGift && form.cardStyle !== 'wrapped' ? { card_template_id: null } : {}),
    ...calendarMoment, // LocalGifts 1.0 section 9: the Gift Calendar occasion this gift is for
    personal_message: hasReveal(form) ? form.personalMessage || null : null,
    video_message_url: hasReveal(form) ? form.videoMessageUrl || null : null,
    occasion: hasReveal(form) ? form.occasion || null : null,
    // #24: the signature typed on the card (front "Afzender" / back "Ondertekend door"). It used to stay in the browser only, so the real
    // Reveal always showed the account name. Empty = the buyer's own name, as before.
    ...(hasReveal(form) && form.cardStyle !== 'wrapped' ? { sender_name: form.senderName?.trim() || null } : {}),
    // the popup choice (guided | editor | none); the server stores it and enforces "none" (no card, message or video)
    ...(isFlow(form.flow) ? { personalisation_mode: form.flow } : {}),
    // Gift Matching Center: the optional Give answer to "How do you know the recipient?", saved with the purchase.
    recipient_relationship: isGift ? relationship || null : null,
    // Real bug found live via Playwright while verifying this task: this
    // used to send the raw UI value (form.sendWhen: 'now'|'later')
    // straight through as delivery_mode — but the backend's real contract
    // is 'now'|'scheduled' (API_DOCS_LG.md §5), so every "Send later"
    // PATCH was rejected with 400 ("delivery_mode must be 'now' or
    // 'scheduled'"), silently leaving the intent's last-SUCCESSFUL value
    // (from before the toggle) in place — which then looked like the
    // toggle had reverted itself. fieldsFromIntent's own read side already
    // translated this correctly; only this write side didn't.
    delivery_mode: isGift && form.sendWhen === 'share' ? 'share' : scheduledAt ? 'scheduled' : 'now',
    scheduled_at: scheduledAt,
    // LocalGifts 1.0 section 8: the zone the delivery time was chosen in (the pickers work in Amsterdam time; see amsterdamLocalToUtcIso).
    ...(scheduledAt ? { scheduled_timezone: 'Europe/Amsterdam' } : {}),
    // Same real bug as the intent's own create call above (see
    // usePersonaliseIntent's doc comment) — this PATCH replaces the whole
    // personalise shape, so leaving `locale` out here would silently wipe
    // it back to the backend's own default on every single save.
    locale,
  };
}

const STEP_ERROR_KEYS = {
  recipient: ['recipientName', 'recipientEmail', 'recipientEmailConfirm', 'scheduledAt'],
  personalise: ['occasion', 'vibe'],
  review: [],
};

function validate(form, t, validOccasions, isWrapped = false) {
  const errors = {};
  if (form.forWhom === 'someone') {
    // Wrapped: names are optional (no name = a neutral "for you")
    if (!isWrapped && !form.recipientName.trim()) errors.recipientName = t('checkout.personalise.error_name', 'Recipient name is required');
    if (form.sendWhen === 'share') {
      // nothing to validate: no recipient email in this delivery method
    } else if (!form.recipientEmail.trim() || !EMAIL_RE.test(form.recipientEmail)) errors.recipientEmail = t('checkout.personalise.error_email', 'A valid recipient email is required');
    else if (!form.recipientEmailConfirm.trim()) errors.recipientEmailConfirm = t('checkout.personalise.error_confirm_email_required', 'Please type the recipient email again to confirm it');
    else if (normEmail(form.recipientEmailConfirm) !== normEmail(form.recipientEmail)) errors.recipientEmailConfirm = t('checkout.personalise.error_confirm_email_mismatch', 'The two email addresses do not match');
    // #65 (19 Nov 2026): the separate "I have checked these details" tick is gone with the second review screen. The recipient email
    // is still typed twice on step 1 and confirmed again by the server at the pay step (recipient_email_confirm).
    // Gift Reveal V10: the occasion is optional (empty = the universal occasion, saved by the server). An occasion an Admin has since
    // deactivated no longer counts as a valid choice.
    if (form.occasion && validOccasions && !validOccasions.includes(form.occasion)) errors.occasion = t('checkout.personalise.error_occasion', 'Please select an occasion');
    if (form.sendWhen === 'later') {
      const iso = combineScheduledAt(form.scheduledDate, form.scheduledTime);
      if (!iso) errors.scheduledAt = t('checkout.personalise.error_datetime', 'Pick a date and time');
      // Re-validated again right before "Continue to payment" is honored
      // (see handleContinue below) — this same check runs at every render,
      // not just once, so a time that was future when picked but has since
      // lapsed while the user lingered on this screen is still caught here.
      else if (new Date(iso) < new Date()) errors.scheduledAt = t('checkout.personalise.error_past_time', 'That time has already passed, please pick a future time');
      else if (form.scheduledDate > maxScheduleDate()) errors.scheduledAt = t('checkout.personalise.error_too_far', 'You can schedule a delivery up to 3 months ahead');
    }
  }
  return errors;
}

/**
 * V9 (3 Dec 2026, migration 265): the Step 2 card type (Personal card | Invitation) and the Invitation draft, restored from the intent. No saved
 * type = the two choices, none preselected. `cardTypesAvailable: false` (migration 265 not applied) = only the Personal card, as before.
 * A restored draft counts as touched: its suggestions are never applied again.
 */
function cardTypeFromIntent(intent, initialStep = null, initialMode = null, flow = null, restoredDraft = null) {
  // Self Receive checkout V3 (3 Dec 2026): a draft belongs to the purchase mode it was saved in. Send as a Gift never opens a Self Receive
  // draft (its chooser starts empty, as before), and Self Receive never opens a Send-as-a-Gift draft.
  const mode = initialMode === 'self' ? 'self' : 'gift';
  const ownDraft = draftScopeOf(intent) === mode ? intent.invitation_draft : null;
  const otherInvitation = intent.card_type === CARD_TYPE.INVITATION && !ownDraft;
  // V3: Self Receive with a Gift Reveal chosen is an Invitation (opened directly, no card / invitation chooser); a checkout that already
  // has a Personal card Gift Reveal from before V3 keeps the chooser.
  const selfInvite = mode === 'self' && intent.card_types_available === true && isFlow(flow) && flow !== 'none' && !hasLegacySelfCard(intent);
  const draft = hydrateDraft(restoredDraft ?? ownDraft);
  return {
    selfInvite,
    cardTypesAvailable: intent.card_types_available === true,
    // an older checkout with a typed message / video (before the card types existed) counts as a saved Personal card
    cardType: selfInvite ? CARD_TYPE.INVITATION
      : otherInvitation ? null
        : intent.card_type === CARD_TYPE.INVITATION || intent.card_type === CARD_TYPE.CARD ? intent.card_type
          : intent.personal_message || intent.video_message_url ? CARD_TYPE.CARD : null,
    inviteDraft: draft,
    inviteStep: initialStep === 'invitation' && draft ? 'details' : draft ? 'front' : 'moment',
    inviteTouched: draft ? { message: true, location: true } : {},
    inviteNotice: null,
  };
}

function fieldsFromIntent(intent, initialMode, urlFlow = null, initialStep = null) {
  // The popup choice: the link that was clicked wins (choosing again on the Gift page changes the route), else what the intent saved.
  let flow = isFlow(urlFlow) ? urlFlow : isFlow(intent.personalisation_mode) ? intent.personalisation_mode : null;
  // 30 Nov 2026 (brief 02): the Gift page's Zelf ontvangen always links with flow=none (no popup any more). Coming back that way to a Self
  // Receive checkout that already has a Gift Reveal keeps it and goes straight on to Step 3, where it can be removed - nothing is lost.
  let keepSelfReveal = initialMode === 'self' && urlFlow === 'none' && !intent.is_gift && (intent.personalisation_mode === 'guided' || intent.personalisation_mode === 'editor') && intent.card_enabled !== false;
  if (keepSelfReveal) flow = intent.personalisation_mode;
  // Self Receive checkout V3, purchase-mode switching: back from Send as a Gift (before paying), the Self Receive invitation saved earlier in
  // this checkout comes back on Step 3. One that was explicitly removed stays removed.
  let restoredDraft = null;
  if (initialMode === 'self' && urlFlow === 'none' && !keepSelfReveal && intent.card_types_available === true && draftScopeOf(intent) !== 'self') {
    const kept = readSelfInvitation(intent.intent_id);
    if (kept?.draft && !kept.removed) { restoredDraft = kept.draft; flow = 'editor'; keepSelfReveal = true; }
  }
  // A brand-new intent (nothing personalised yet) has is_gift: false and no
  // recipient data — seed from the URL that was actually clicked into
  // (Gift Detail's own CTA) rather than defaulting blindly to "myself".
  // 30 Nov 2026 (brief 02): a Self Receive purchase has no recipient, so its saved card (message, video, card texts) also counts; else
  // "Bewerken" on Step 3 reopened the Gift Reveal editor empty.
  const hasRealPersonaliseData = intent.is_gift || intent.recipient_name || intent.recipient_email
    || intent.personal_message || intent.video_message_url || intent.card_copy || intent.card_type || intent.invitation_draft;
  if (!hasRealPersonaliseData) {
    return {
      flow,
      autoCheckout: keepSelfReveal,
      forWhom: initialMode === 'self' ? 'myself' : 'someone',
      sendWhen: initialMode === 'later' ? 'later' : 'now',
      cardStyle: 'classic',
      // LocalGifts 1.0 section 6 - card: *Auto = still following the suggestion (until the buyer edits it by hand)
      cardTemplateId: null, cardTitle: '', cardSubtitle: '', senderName: '', cardAuto: true, titleAuto: true, subtitleAuto: true, messageAuto: true, senderTouched: false,
      cardLang: null, cardDrafts: {}, cardMomentKey: null,
      // Gift Flow V4.4 card (migration 228): on by default; the front/back follow the occasion's approved texts until the buyer edits them.
      ...CARD_DEFAULTS,
      ...cardTypeFromIntent(intent, initialStep, initialMode, flow, restoredDraft),
      recipientName: '',
      recipientEmail: '',
      recipientEmailConfirm: '',
      detailsConfirmed: false,
      occasion: '',
      personalMessage: '',
      videoMessageUrl: '',
      scheduledDate: '',
      scheduledTime: '',
    };
  }
  const scheduled = intent.scheduled_at ? new Date(intent.scheduled_at) : null;
  // coming back here (Edit) after already confirming THIS address: keep it confirmed
  const alreadyConfirmed = !!intent.recipient_email && normEmail(readRecipientConfirmation(intent)) === normEmail(intent.recipient_email);
  return {
    flow,
    autoCheckout: keepSelfReveal,
    forWhom: initialMode === 'self' ? 'myself' : 'someone',
    sendWhen: intent.delivery_mode === 'scheduled' ? 'later' : intent.delivery_mode === 'share' ? 'share' : 'now',
    cardStyle: LG_WRAPPED ? (intent.card_style ?? 'classic') : 'classic',
    cardTemplateId: intent.card_template_id ?? null,
    cardTitle: intent.card_title ?? '',
    cardSubtitle: intent.card_subtitle ?? '',
    senderName: intent.sender_name ?? '',
    cardAuto: !intent.card_template_id,
    titleAuto: !intent.card_title,
    subtitleAuto: !intent.card_template_id, // a saved card with no subtitle is the buyer's choice
    cardLang: intent.card_template_id ? (intent.locale ?? null) : null,
    cardDrafts: {},
    cardMomentKey: null,
    messageAuto: !intent.personal_message,
    senderTouched: !!intent.sender_name,
    ...cardFieldsFromIntent(intent),
    ...cardTypeFromIntent(intent, initialStep, initialMode, flow, restoredDraft),
    // 30 Nov 2026 (brief 02): "Gift Reveal toevoegen" on Step 3 after a purchase without Gift Reveal: the card is on again
    ...(flow && flow !== 'none' && (intent.personalisation_mode === 'none' || restoredDraft) ? { cardEnabled: true } : {}),
    recipientName: intent.recipient_name ?? '',
    recipientEmail: intent.recipient_email ?? '',
    recipientEmailConfirm: alreadyConfirmed ? (intent.recipient_email ?? '') : '',
    detailsConfirmed: alreadyConfirmed,
    occasion: intent.occasion ?? '',
    personalMessage: intent.personal_message ?? readSkippedCard(intent)?.personalMessage ?? '',
    videoMessageUrl: intent.video_message_url ?? readSkippedCard(intent)?.videoMessageUrl ?? '',
    scheduledDate: scheduled ? utcIsoToAmsterdamParts(scheduled).date : '',
    scheduledTime: scheduled ? utcIsoToAmsterdamParts(scheduled).time : '',
  };
}

const CARD_DEFAULTS = { cardEnabled: true, cardSetId: null, cardFront: null, frontEdited: false, frontStale: false, backVariant: null, cardLabel: '', cardName: '', cardEmoji: null, giverJoins: false };

// Answer 8 (19 Nov 2026): a skipped card sends no message to the server, so its draft (message + video) is kept for this browser
// session only. Going back from "Controleer & betaal" and adding the card after all brings the typed text back. No permanent draft.
function readSkippedCard(intent) {
  if (intent.card_enabled !== false) return null;
  try { return JSON.parse(sessionStorage.getItem(skippedCardKey(intent.intent_id)) ?? 'null'); } catch { return null; }
}

/** Gift Flow V4.4: the saved card choices back into the form (a resumed checkout keeps the buyer's own edits). */
function cardFieldsFromIntent(intent) {
  const c = intent.card_copy ?? null;
  return {
    ...CARD_DEFAULTS,
    cardEnabled: intent.card_enabled !== false,
    cardSetId: c?.set_id ?? null,
    cardFront: c?.front_edited && c.front ? c.front : null,
    frontEdited: !!c?.front_edited,
    backVariant: c?.back_variant ?? null,
    cardLabel: c?.card_label ?? '',
    cardName: intent.card_display_name ?? '',
    cardEmoji: intent.card_emoji ?? null,
    // Answer 6: "Ik doe mee" as the sender chose it (older drafts: a giver-joins text means it was chosen).
    giverJoins: c?.giver_joins === true || /^LG-J0[1-6]$/.test(c?.set_id ?? ''),
  };
}

export function PersonaliseScreen({ initialMode }) {
  return (
    <Suspense fallback={<PersonaliseSkeleton />}>
      <PersonaliseScreenInner initialMode={initialMode} />
    </Suspense>
  );
}

function PersonaliseSkeleton() {
  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 p-4">
      <Skeleton className="h-6 w-2/3" />
      <Skeleton className="h-11 w-full rounded-lg" />
      <Skeleton className="h-11 w-full rounded-lg" />
      <Skeleton className="h-24 w-full rounded-xl" />
    </div>
  );
}

function PersonaliseScreenInner({ initialMode }) {
  const router = useRouter();
  const { t, locale } = useLocalization();
  // TASK 25 fix: giftId comes from useParams(), not a `params` prop read by
  // the page.js wrapper — this Next.js version made that prop a Promise
  // (AGENTS.md's own "not the Next.js you know" notice); useParams() is
  // the documented Client Component hook, and every page in this app is
  // already 'use client'.
  const { giftId } = useParams();
  const searchParams = useSearchParams();
  const lapsed = searchParams.get('lapsed') === '1'; // Payment's own 400 scheduled_at_lapsed sent us back here
  useTrackOnce('checkout_started', { gift_id: giftId, mode: initialMode }); // tracking option B (+ Meta InitiateCheckout)
  const confirmRecipient = searchParams.get('confirm_recipient') === '1'; // Payment sent us back: the recipient was never confirmed
  const occasionRequired = searchParams.get('occasion_required') === '1'; // Payment's own 400 occasion_required sent us back here
  // UXUI pack §5/§6 — the flexible Value gift tile chosen on Gift Detail
  // (`?amount=2500`), only ever read on this screen's own FIRST intent
  // creation (usePersonaliseIntent's own comment) — a resumed intent keeps
  // its already-confirmed server-side selection regardless of what's in
  // the URL on a later visit.
  const amountParam = searchParams.get('amount');
  const selectedValueCents = amountParam ? Number(amountParam) : null;
  // Home Delivery: the recipient's four-digit postcode, checked on the Gift page (the server checks it again here and before paying).
  const deliveryPc4 = /^[1-9][0-9]{3}$/.test(searchParams.get('pc4') ?? '') ? searchParams.get('pc4') : null;
  const { session } = useCustomerAuth();
  const { data: gift, isLoading: giftLoading } = useQuery({
    queryKey: ['checkout-gift', giftId],
    queryFn: () => lgCustomerApi.giftDetail(giftId).then((res) => res.data),
    enabled: !!giftId,
  });

  // The Gift Calendar occasion this gift is for (set when Give was opened from the calendar or a reminder), so the purchase is linked to it.
  const calType = useCalendarContextStore((s) => s.calType);
  const calId = useCalendarContextStore((s) => s.calId);
  const calYear = useCalendarContextStore((s) => s.calYear);
  const calAt = useCalendarContextStore((s) => s.calAt);
  const calDate = useCalendarContextStore((s) => s.calDate);
  const calendarMoment = useMemo(() => calendarMomentPayload({ calType, calId, calYear, calAt }), [calType, calId, calYear, calAt]);

  const { status: intentStatus, intent, ensureIntent, patchIntent } = usePersonaliseIntent(giftId, {
    calendarMoment,
    buyerEmail: session?.user?.email ?? null,
    // Real bug found live (client-reported): a signed-in EN customer's gift
    // — and everything downstream of it, the recipient email and both
    // reveal pages — still came out in Dutch, because this call never sent
    // `locale` at all. `useLocalization()`'s own current site language is
    // the one real signal for "what language is this buyer using" that
    // exists anywhere in the checkout flow.
    locale,
    selectedValueCents,
    deliveryPc4,
  });

  useEffect(() => {
    ensureIntent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [giftId]);

  // Form state, seeded once per real intent (not re-seeded by our own
  // PATCH responses — guarded by `seededFor`, the same "adjust state during
  // render" pattern this codebase already uses (DiscoverShell.jsx's own
  // `pageState`) rather than a useEffect that calls setState.
  const [form, setForm] = useState(null);
  const [seededFor, setSeededFor] = useState(null);

  if (intent && intent.intent_id !== seededFor) {
    setForm(fieldsFromIntent(intent, initialMode, searchParams.get('flow'), searchParams.get('step')));
    setSeededFor(intent.intent_id);
  }

  // Preselect from the Give flow (client brief: "If an occasion was already
  // selected in the Give flow, automatically preselect it... must remain
  // editable"). `giveStore.occasion` is a Give-taxonomy item id (a separate
  // concern from this screen's own plain-string occasion — see giveStore.js's
  // own doc comment), scoped to the SAME browser session/store, so it's
  // still readable here even though Give and checkout are different routes.
  // Resolved via the already-cached `useGiveTaxonomy()` query (no extra
  // fetch) — `label_en` is used deliberately, not `system_key`, because it's
  // the exact same 6 strings this screen's own OCCASION_OPTIONS/lib/email.js
  // already key off (both seeded from the same 137_give_taxonomy.sql). Only
  // ever applied once per intent, and only when this screen's own occasion
  // isn't set yet — never overwrites a value the customer already chose
  // here or that the intent already had saved.
  const giveOccasionId = useGiveStore((s) => s.occasion);
  const { data: giveTaxonomy } = useGiveTaxonomy();
  // The occasions offered are the Admin-managed, ACTIVE ones (Give taxonomy),
  // so deactivating or renaming one in Admin takes effect here. The value
  // sent stays the occasion's English label (what lib/email.js keys its
  // banner text off); the hard-coded list below is only the fallback while
  // the taxonomy is still loading.
  //
  // Gift Reveal V10: GET /api/lg/occasions (the same Admin taxonomy, with reveal copy) drives the picker: the universal occasion is selected
  // by default, ~6 shortcuts + "All occasions". While it is empty (migration 219 not applied) the Give taxonomy list below is used, as before.
  const { data: occasionData } = useOccasions();
  const v10Occasions = occasionData?.occasions?.length ? occasionData.occasions : null;
  const v10Categories = occasionData?.categories ?? [];
  const defaultOccasionValue = v10Occasions?.find((o) => o.is_default)?.value ?? null;
  const occasionOptions = giveTaxonomy?.occasions?.length
    ? giveTaxonomy.occasions.map((o) => ({ value: o.label_en, icon: o.icon_key, label: locale === 'nl' ? o.label_nl : o.label_en }))
    : OCCASION_OPTIONS.map((o) => ({ value: o.value, icon: o.icon, label: t(o.labelKey, o.fallback) }));
  const validOccasions = v10Occasions
    ? v10Occasions.map((o) => o.value)
    : giveTaxonomy?.occasions?.length ? occasionOptions.map((o) => o.value) : null;
  // UXUI pack §3 rebuild — Give's own Step 1/2 now collect recipient name/
  // email and a date/time too (previously only occasion existed in
  // `giveStore`), so this same seed-once-per-intent pass now also applies
  // those, each independently guarded exactly like occasion below: only
  // when THIS field is still empty, never overwriting something the
  // customer already set here or that the intent already had saved.
  const giveRelationship = useGiveStore((s) => s.recipientRelationship);
  const giveRecipientName = useGiveStore((s) => s.recipientName);
  const giveRecipientEmail = useGiveStore((s) => s.recipientEmail);
  const giveScheduledDate = useGiveStore((s) => s.scheduledDate);
  const giveScheduledTime = useGiveStore((s) => s.scheduledTime);
  // A state (not a ref) — this file's own "adjust state during render"
  // pattern (see `seededFor` just above) requires reading/writing during
  // render, which a ref can't safely do (React flags synchronous ref
  // reads/writes in render as unsafe — they don't participate in the
  // render/commit cycle the way state does).
  const [appliedGiveOccasionFor, setAppliedGiveOccasionFor] = useState(null);
  // RV-01 (ONE MASTER 13 Nov): the current Give (3-step) journey's explicit occasion preselects the same V10 Reveal occasion; a skipped
  // or broad choice maps to nothing and Reveal keeps Universal (RV-02).
  const give3MomentKey = useGive3Store((s) => s.momentKey);
  const give3OccasionKey = useGive3Store((s) => s.occasionKey);
  const give3SubOccasionKey = useGive3Store((s) => s.subOccasionKey);
  const give3RevealKey = revealKeyFromGive({ momentKey: give3MomentKey, occasionKey: give3OccasionKey, subOccasionKey: give3SubOccasionKey });
  const give3OccasionValue = give3RevealKey ? (v10Occasions?.find((o) => o.key === give3RevealKey)?.value ?? null) : null;
  // 27 Nov 2026 (Calendar Gifts, scheduled delivery): a gift for a calendar occasion preselects "send later"; the occasion's day is filled in when
  // it is today or ahead and within the 3-month limit, the time stays empty so the buyer picks when it is sent (validation asks for both).
  const fromCalendar = !!calendarMoment.calendar_moment_id;
  const calendarSendDate = fromCalendar && calDate && calDate >= new Date().toISOString().slice(0, 10) && calDate <= maxScheduleDate() ? calDate : null;
  if (form && giveTaxonomy && (!give3RevealKey || v10Occasions) && appliedGiveOccasionFor !== seededFor) {
    const matchedLabel = give3OccasionValue ?? (giveOccasionId ? giveTaxonomy.occasions?.find((o) => o.id === giveOccasionId)?.label_en : null);
    setAppliedGiveOccasionFor(seededFor);
    setForm((prev) => ({
      ...prev,
      occasion: (!prev.occasion || prev.occasion === defaultOccasionValue) && matchedLabel ? matchedLabel : prev.occasion,
      recipientName: initialMode !== 'self' && !prev.recipientName && giveRecipientName ? giveRecipientName : prev.recipientName,
      recipientEmail: initialMode !== 'self' && !prev.recipientEmail && giveRecipientEmail ? giveRecipientEmail : prev.recipientEmail,
      // A Give-set recipient implies "for someone", matching this screen's
      // own existing toggle — only applied alongside a real seeded name,
      // never flips `forWhom` on its own.
      // UI-C03 (16 Nov): "Voor jezelf" from the Gift page is a self-purchase; a Give recipient name never turns it into a gift.
      forWhom: initialMode !== 'self' && !prev.recipientName && giveRecipientName ? 'someone' : prev.forWhom,
      scheduledDate: !prev.scheduledDate && (giveScheduledDate || calendarSendDate) ? (giveScheduledDate || calendarSendDate) : prev.scheduledDate,
      scheduledTime: !prev.scheduledTime && giveScheduledTime ? giveScheduledTime : prev.scheduledTime,
      sendWhen: !prev.scheduledDate && (giveScheduledDate || (fromCalendar && prev.sendWhen !== 'share')) ? 'later' : prev.sendWhen,
    }));
  }

  // Gift Reveal V10: no occasion (or one no longer offered) = the universal default, shown selected. Adjusted during render like the
  // prefill above; it is saved with the next PATCH / Continue (and the server saves the default anyway when the occasion is empty).
  if (form && defaultOccasionValue && (!form.occasion || !validOccasions.includes(form.occasion))) {
    // Decide on the LATEST value: the Give prefill above may have queued an occasion in this same render (RV-01), which the default
    // must not overwrite (it used to, so a Give "Verjaardag" ended up as Universeel).
    setForm((prev) => (!prev.occasion || !validOccasions.includes(prev.occasion) ? { ...prev, occasion: defaultOccasionValue } : prev));
  }

  const [errors, setErrors] = useState({});
  const [continuing, setContinuing] = useState(false);
  // 26 Oct review, item 1: the one long form is now three steps (Recipient -> Personalise -> Review); Payment is its own route.
  // #65: "Wijzigen" on the payment page opens the matching part: ?step=card for the card, otherwise the recipient step.
  // 23 Nov 2026 purchase flow: sub-steps are recipient | personalise (the existing editor) | occasion + card (guided 2A / 2B). null = the
  // first step of this journey; ?step= (the payment page's "Wijzigen") opens the matching one.
  const [sub, setSub] = useState(null);
  const [stepParam] = useState(() => searchParams.get('step'));
  function stepOf(f) {
    if (!f) return 'recipient';
    if (sub) return sub;
    const someone = f.forWhom === 'someone';
    // 24 Nov 2026 (#24): both popup routes (guided / editor) open the same two-screen editor (1/2 Opening, 2/2 Kaart)
    // Checkout V7: the pay page's "Gelegenheid & voorkant" opens the Occasion tab (?step=occasion), "Persoonlijke boodschap" the Message tab (?step=card)
    if ((stepParam === 'card' || stepParam === 'occasion' || stepParam === 'invitation') && hasReveal(f)) return 'personalise';
    if (someone) return 'recipient';
    if (!isFlow(f.flow) || f.flow === 'none') return 'review'; // Self Receive without Gift Reveal goes straight to checkout
    return 'personalise';
  }
  const curStepFor = (f) => stepOf(f);
  const [saveError, setSaveError] = useState(null);
  // Review #4 — the phone's card-preview sheet. It only toggles visibility; the
  // form lives in this component, so closing/reopening never loses an entry.
  const [previewOpen, setPreviewOpen] = useState(false);
  const [revealOpen, setRevealOpen] = useState(false);
  // Gift Flow V4.4 card editor: which tab (1/2 Opening, 2/2 Kaart) and which side is being edited inline.
  const [cardTab, setCardTab] = useState(() => (searchParams.get('step') === 'card' ? 'card' : 'opening')); // payment's "Wijzigen" -> 2/2
  const [cardEditing, setCardEditing] = useState(null);

  // ── Gift Wrapped 2.0 (#52 part B) ─────────────────────────────────────────────────────────────────────────────────────────────
  const queryClient = useQueryClient();
  const wrappedEnabled = useWrappedEnabled();
  const isWrapped = wrappedEnabled && form?.cardStyle === 'wrapped' && form?.forWhom === 'someone';

  const giveWish = useGiveStore((s) => s.goalWish);
  const { data: wrappedDraft } = useWrappedDraft(intent?.intent_id, isWrapped);
  const storyValue = (() => {
    const st = wrappedDraft?.story;
    const hasV3Story = !!st?.story?.story_number; // older snapshots carry the legacy vibes: they never pre-select anything
    const wishKey = (hasV3Story ? st.wish_key : null) ?? giveWish ?? null;
    return {
      senderName: st ? st.sender_name ?? '' : wrappedDraft?.options?.sender_name ?? '',
      wishKey,
      vibeKey: hasV3Story && st.wish_key === wishKey ? st.vibe_key : null,
      // a saved Together choice only counts while this Gift still offers it (the toggle is hidden otherwise, so it could never be undone)
      together: !!st?.together?.enabled && !!wrappedDraft?.options?.together_available,
      togetherTermsAccepted: !!st?.together?.terms_accepted && !!wrappedDraft?.options?.together_available,
    };
  })();
  const [wrappedEdit, setWrappedEdit] = useState(null); // the buyer's unsaved changes on top of the saved story
  const wrappedValue = wrappedEdit ?? storyValue;
  const [anotherNotice, setAnotherNotice] = useState(null);
  const [anotherBusy, setAnotherBusy] = useState(false);
  const [togetherError, setTogetherError] = useState(null);
  const [previewStory, setPreviewStory] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState(null);
  // story numbers already shown for the current Wish + vibe (internal only, never displayed); a different Wish or vibe starts over
  const [seen, setSeen] = useState({ key: null, nums: [] });
  const seenKey = `${wrappedValue.wishKey}|${wrappedValue.vibeKey}`;
  const seenNums = seen.key === seenKey ? seen.nums : [];
  const changeWrapped = (patch) => {
    if ('wishKey' in patch || 'vibeKey' in patch) { setAnotherNotice(null); setTogetherError(null); setPreviewError(null); }
    if ('together' in patch) setTogetherError(null);
    setWrappedEdit((prev) => ({ ...(prev ?? storyValue), ...patch }));
  };
  const { data: wrappedVibes, isLoading: vibesLoading } = useWrappedVibes({ wish: wrappedValue.wishKey, locale, enabled: isWrapped });
  const { data: giveTaxonomyForWrapped } = useGiveTaxonomy();
  const offeredVibes = wrappedVibes?.vibes ?? [];
  const chosenVibe = offeredVibes.find((v) => v.key === wrappedValue.vibeKey);
  const vibeContextError = isWrapped && wrappedVibes && wrappedValue.vibeKey && !chosenVibe
    ? t('wrapped.story_unavailable', 'This vibe is not available right now. Please choose another vibe.')
    : null;
  const savedMatchesChoice = wrappedDraft?.story?.wish_key === wrappedValue.wishKey && wrappedDraft?.story?.vibe_key === wrappedValue.vibeKey;
  const canAnother = !!chosenVibe && (chosenVibe.story_count >= 2 || (savedMatchesChoice && !!wrappedDraft?.story_meta?.can_pick_another));
  const paymentChangedNotice = searchParams.get('wrapped_changed') === '1';
  const patchTimerRef = useRef(null);
  // Set by updateForm, consumed by the effect below — never read/written
  // during render, only inside the updater (a plain ref write, no side
  // effect) and inside the effect itself.
  const commitRequestRef = useRef(null);

  useEffect(() => () => clearTimeout(patchTimerRef.current), []);

  // Real bug found live (client-reported: a selected Occasion kept silently
  // reverting to unset before payment, reproduced with Playwright): two `{
  // immediate: true }` toggles fired close together (e.g. "For someone
  // else" then an Occasion tile) used to each start their own PATCH with no
  // ordering guarantee between them, and — separately — a caller awaiting
  // `patchIntent()` could get a premature `null` back while an earlier call
  // was still in flight, letting `handleContinue` navigate to Payment
  // before the real save had landed. Both are actually fixed inside
  // `patchIntent` itself now (useCheckoutIntent.js's own updated header
  // comment) — every call here always genuinely awaits its own data being
  // sent, in order, regardless of how close together they fire.
  // Gift Flow V4.4 (migration 228): the card part of every save. A skipped card sends no message / video (the draft stays in the form,
  // so "Kaart alsnog toevoegen" restores it); a gift for yourself freezes the automatic self-gift text (LG-S01), never a sender.
  function cardFieldsFor(f) {
    if (!f || (wrappedEnabled && f.cardStyle === 'wrapped' && f.forWhom === 'someone')) return {};
    // 23 Nov 2026: "without Gift Reveal" = no card at all (the server enforces the same).
    if (f.flow === 'none') return { card_enabled: false, personal_message: null, video_message_url: null };
    // Self Receive with a chosen personalisation uses the same card as a gift (below); only a journey from before this release keeps the
    // automatic self text.
    if (f.forWhom === 'myself' && !isFlow(f.flow)) return { card_enabled: true, card_copy: cardSnapshot({ ...f, cardFront: null, frontEdited: false, giverJoins: false }, null, locale), card_emoji: null, card_display_name: null }; // answer 6: the chosen self text (S01-S03)
    // V9: an Invitation carries no personal-card texts (its own draft goes with card_type below); the server clears them too.
    if (isInvitation(f)) return { card_enabled: f.cardEnabled !== false, card_copy: null, card_emoji: null, card_display_name: null, personal_message: null, video_message_url: null };
    const row = f.occasion ? (v10Occasions?.find((o) => o.value === f.occasion) ?? null) : null;
    return {
      card_enabled: f.cardEnabled !== false,
      card_copy: cardSnapshot(f, row, locale),
      card_emoji: f.cardEmoji ?? null,
      card_display_name: f.cardName?.trim() || null,
      ...(f.cardEnabled === false ? { personal_message: null, video_message_url: null } : {}),
    };
  }
  // V9: the card type + the Invitation draft (each editor's content is kept in the form; only the chosen type ends up in the Gift).
  const cardTypeFieldsFor = (f) => (f?.cardTypesAvailable ? { card_type: f.cardType ?? null, invitation_draft: draftPayload(f.inviteDraft) } : {});
  const payloadFor = (f) => ({ ...buildPayload(f, locale, giveRelationship, calendarMoment), ...cardFieldsFor(f), ...cardTypeFieldsFor(f) });

  function commitPatch(nextForm) {
    clearTimeout(patchTimerRef.current);
    setSaveError(null);
    // Direct user bug fix (2026-09-15) — same dead comparison as
    // handleContinue's own catch block below (its comment has the full
    // writeup): `error === 'not_editable'` never matches, since the
    // controller always translates that sentinel into a real message
    // before it reaches the client. Show the backend's own message.
    patchIntent(payloadFor(nextForm)).catch((err) => {
      setSaveError(err.response?.data?.error || t('checkout.personalise.error_save', 'Could not save your changes, please try again.'));
    });
  }

  /**
   * Two real bugs found live via Playwright while verifying this task, both
   * from the same root cause (a network side effect called from the wrong
   * place) and both fixed together here:
   *
   * 1. The original version called commitPatch() (a real network call)
   *    FROM INSIDE the setForm() updater function. React's StrictMode
   *    (dev-mode default) intentionally double-invokes updater functions
   *    to catch exactly this kind of impurity — so every toggle/keystroke
   *    fired its PATCH twice, and the two requests could resolve out of
   *    order, letting a stale one silently overwrite a newer toggle's
   *    result.
   * 2. The FIRST fix (computing `next` from the `form` closure directly,
   *    skipping the functional updater to move the side effect out)
   *    introduced a DIFFERENT bug: two rapid updateForm() calls in the same
   *    tick (e.g. filling the date then the time input back-to-back) could
   *    both read the SAME stale `form` snapshot before either state update
   *    had committed, so the second call's `{...form, ...patch}` silently
   *    dropped the first call's change (observed: filling the scheduled
   *    date/time reset the already-typed recipient name/email back to "").
   *
   * Both are fixed by going back to the functional updater (always builds
   * on the truly-latest state, correct under rapid-fire calls) while
   * keeping the side effect OUT of it — `commitRequestRef` records what to
   * commit and how, and a `useEffect` keyed on `form` (which only reacts
   * once React has actually applied the merged state) performs the real
   * commit. Writing to a ref inside the updater is safe under StrictMode's
   * double-invoke (it's not itself an observable side effect, just a plain
   * value write) unlike calling patchIntent() there ever was.
   *
   * 3. A THIRD real bug, found live (client-reported: selecting an Occasion
   *    visibly worked in the UI, but it never actually saved — the field
   *    stayed `null` in the DB on every real purchase). Root cause: the
   *    effect below used to also guard with `req.next !== form` ("is this
   *    still our own latest request"), comparing object REFERENCES. Under
   *    React 18 StrictMode (Next dev server default), a functional updater
   *    can be invoked twice per update for purity-checking — both calls
   *    compute an equal-BY-VALUE `next` object, but they're different
   *    object instances, and only one of them ends up as the actually
   *    committed `form`. `commitRequestRef.current` ends up holding
   *    whichever invocation ran last, which isn't guaranteed to be the one
   *    React actually kept — so the reference comparison could fail even
   *    though the ref's data was perfectly correct, silently dropping the
   *    whole commit (confirmed live: logged `matches:false` for the
   *    Occasion update specifically, while plain text-input updates
   *    happened to match). The ref is only ever written by updateForm and
   *    only ever read/cleared here, so simply trusting its presence (`!req`)
   *    — without also demanding it reference-equal the current `form` — is
   *    both correct and immune to this StrictMode identity mismatch.
   */
  function updateForm(patch, { immediate = false } = {}) {
    setForm((prev) => {
      const next = { ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) }; // V9: a function patch builds on the latest form
      commitRequestRef.current = { next, immediate };
      return next;
    });
  }

  useEffect(() => {
    const req = commitRequestRef.current;
    if (!req) return; // no pending commit from updateForm — nothing to do
    commitRequestRef.current = null;
    // Self Receive checkout V3: the invitation editor saves only on "Uitnodiging opslaan". Until then nothing is sent, so leaving the editor
    // (back / cancel) keeps the invitation saved earlier instead of silently replacing it with an unsaved edit.
    if (selfInviteEditing(req.next)) return;
    if (req.immediate) {
      commitPatch(req.next);
    } else {
      clearTimeout(patchTimerRef.current);
      patchTimerRef.current = setTimeout(() => commitPatch(req.next), PATCH_DEBOUNCE_MS);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form]);

  // Shallow URL sync — reflects the current mode WITHOUT a hard navigation.
  //
  // A third, more fundamental bug found live via Playwright while
  // verifying this task, on top of the two documented on updateForm()
  // above: `router.replace()` (next/navigation) between
  // /personalise/now, /later, /self — three DIFFERENT page.js route
  // files, even though all three render this same <PersonaliseScreen> —
  // does NOT reconcile as "the same component, new props" the way this
  // was originally (wrongly) assumed. Each is its own route segment;
  // Next's router genuinely unmounts and remounts that segment's tree on
  // a route change, regardless of what the leaf component renders.
  // Confirmed by screenshot: toggling "Send later" produced a blank-page
  // flash, then a freshly-mounted, EMPTY form (all typed recipient
  // name/email lost) — ensureIntent()'s own de-dupe guard (see
  // useCheckoutIntent.js) correctly resumed the same intent rather than
  // creating a second one, but every bit of not-yet-committed local state
  // was wiped by the remount regardless.
  //
  // Fixed with the browser's native History API directly
  // (`history.replaceState`), bypassing next/navigation's router
  // entirely — this is genuinely what "shallow URL sync, no remount"
  // requires: only the address bar/history entry changes; nothing about
  // React's component tree is touched, so local `form` state (and every
  // hook's own state) survives exactly as this task's own brief specifies.
  useEffect(() => {
    if (!form) return;
    window.history.replaceState(window.history.state, '', urlFor(giftId, form.forWhom, form.sendWhen, form.flow));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [giftId, form?.forWhom, form?.sendWhen, form?.flow]);

  // Saves the Wrapped choices; the SERVER builds the snapshot (names, message, video, Gift facts, prices) and answers with that version.
  async function saveWrappedStory(extra = {}) {
    const v = wrappedValue;
    const res = await lgCustomerApi.saveWrappedStory(intent.intent_id, {
      wish_key: v.wishKey || undefined,
      vibe_key: v.vibeKey || undefined,
      sender_name: v.senderName,
      together: v.together,
      together_terms_accepted: v.togetherTermsAccepted,
      ...extra,
    });
    queryClient.setQueryData(['wrapped-draft', intent.intent_id], res.data);
    const n = res.data?.story?.story?.story_number;
    if (n != null) setSeen({ key: seenKey, nums: [...new Set([...seenNums, n])] });
    setWrappedEdit(null);
    return res.data;
  }

  // Friendly NL/EN message for a failed Wrapped save; some codes also repair the form (Together off, vibe list refreshed).
  function wrappedErrorMessage(err, fallback) {
    const code = err.response?.data?.error;
    switch (code) {
      case 'story_unavailable':
        queryClient.invalidateQueries({ queryKey: ['wrapped-vibes'] });
        changeWrapped({ vibeKey: null });
        return t('wrapped.story_unavailable', 'This vibe is not available right now. Please choose another vibe.');
      case 'wish_required': return t('wrapped.wish_required', 'Please choose an occasion.');
      case 'vibe_required': return t('wrapped.vibe_required', 'Please choose a vibe.');
      case 'together_story_unsupported': {
        const msg = t('wrapped.together_unsupported', 'This story has no Together version. Choose another story or turn Together off.');
        changeWrapped({ together: false, togetherTermsAccepted: false });
        setTogetherError(msg);
        return msg;
      }
      default: return err.response?.data?.message || err.response?.data?.error || fallback;
    }
  }

  async function handleAnotherStory() {
    if (!form || anotherBusy || !wrappedValue.wishKey || !wrappedValue.vibeKey) return;
    setAnotherBusy(true);
    setAnotherNotice(null);
    setPreviewError(null);
    try {
      await saveWrappedStory({ another_story: true, exclude_story_numbers: seenNums });
      setAnotherNotice(t('wrapped.another_done', 'We picked another story for you.'));
    } catch (err) {
      setPreviewError(wrappedErrorMessage(err, t('wrapped.another_error', 'Could not pick another story. Please try again.')));
    } finally {
      setAnotherBusy(false);
    }
  }

  async function handlePreviewWrapped() {
    if (!form || previewing) return;
    setPreviewError(null);
    if (!wrappedValue.wishKey) { setPreviewError(t('wrapped.wish_required', 'Please choose an occasion.')); return; }
    if (!wrappedValue.vibeKey) { setPreviewError(t('wrapped.vibe_required', 'Please choose a vibe.')); return; }
    if (vibeContextError) { setPreviewError(vibeContextError); return; }
    setPreviewing(true);
    clearTimeout(patchTimerRef.current);
    try {
      await patchIntent(payloadFor(form)); // the story is built from what is saved on the server
      setPreviewStory((await saveWrappedStory()).story);
    } catch (err) {
      setPreviewError(wrappedErrorMessage(err, t('wrapped.preview_error', 'Could not build the preview. Please try again.')));
    } finally {
      setPreviewing(false);
    }
  }

  // #65: Card (2/3) continues straight to the one "Controleer & betaal" page (3/3); the in-page review step is gone. `patch` lets the
  // card editor's own buttons set the card on/off in the same click (Volgende = with card, skip = without).
  async function handleContinue(patch = null) {
    if (!form) return;
    const f = patch && typeof patch === 'object' && !('nativeEvent' in patch) ? { ...form, ...patch } : form;
    if (f !== form) updateForm(patch, { immediate: true });
    const validationErrors = validate(f, t, validOccasions, isWrapped);
    // V9: an Invitation must have a moment and a complete front before Step 3 (the same checks as a standalone invitation), and an account.
    if (isInvitation(f) && hasReveal(f) && f.cardEnabled !== false && curStepFor(f) === 'personalise') {
      const invErr = !f.inviteDraft ? 'gi.error.moment' : !session ? 'gi.signin.title' : validateDraft({ ...f.inviteDraft, wishlist_on: false });
      if (invErr) {
        updateForm({ inviteNotice: invErr, inviteStep: !f.inviteDraft ? 'moment' : ['inv.validate.lines', 'inv.validate.photo'].includes(invErr) ? 'front' : f.inviteStep, autoCheckout: false });
        return;
      }
    }
    if (isWrapped) {
      if (!wrappedValue.wishKey) validationErrors.vibe = t('wrapped.wish_required', 'Please choose an occasion.');
      else if (!wrappedValue.vibeKey) validationErrors.vibe = t('wrapped.vibe_required', 'Please choose a vibe.');
      else if (vibeContextError) validationErrors.vibe = vibeContextError;
    }
    const curStep = curStepFor(f);
    if (curStep === 'recipient') {
      const keys = STEP_ERROR_KEYS.recipient;
      const own = Object.fromEntries(Object.entries(validationErrors).filter(([k]) => keys.includes(k)));
      setErrors(own);
      if (own.vibe) setPreviewError(own.vibe);
      if (Object.keys(own).length) return;
      // Delivery & recipient -> the editor (1/2 Opening) | (without Gift Reveal) straight to checkout. An edit started from the pay page's
      // "Wijzigen" (?step=recipient) also returns straight to checkout: the card is already done (the full check below still sends the
      // buyer to it when something there is missing).
      const next = f.flow === 'none' || (stepParam === 'recipient' && !sub) ? null : 'personalise';
      if (next) {
        setSub(next);
        setCardTab('opening');
        if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
    }
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length) {
      // an earlier step is incomplete: take the buyer back to it
      const back = ['recipient', 'personalise'].find((st) => Object.keys(validationErrors).some((k) => STEP_ERROR_KEYS[st].includes(k)));
      if (back === 'recipient' && f.forWhom === 'someone') setSub('recipient');
      else if (back === 'personalise') { setSub('personalise'); setCardTab('opening'); }
      if (validationErrors.vibe) setPreviewError(validationErrors.vibe);
      return;
    }

    setContinuing(true);
    setSaveError(null);
    clearTimeout(patchTimerRef.current);
    try {
      // patchIntent() itself now guarantees this genuinely waits for THIS
      // call's data to be sent, even if an earlier toggle's save is still
      // in flight (see useCheckoutIntent.js's own updated comment) — this
      // used to be able to resolve before the real save had landed, which
      // is exactly how Continue could reach Payment with a stale intent.
      await patchIntent(payloadFor(f));
      if (isWrapped) await saveWrappedStory(); // the story the buyer pays for is saved (and versioned) before Payment
      try {
        if (f.forWhom === 'someone') sessionStorage.setItem(recipientConfirmKey(intent.intent_id), normEmail(f.recipientEmail));
      } catch { /* sessionStorage unavailable: the Payment step will send the buyer back to confirm */ }
      // Self Receive V3: the saved invitation is kept for this session (purchase-mode switching restores it)
      if (f.selfInvite && f.forWhom === 'myself' && isInvitation(f) && f.flow !== 'none' && f.cardEnabled !== false) rememberSelfInvitation(intent.intent_id, draftPayload(f.inviteDraft));
      router.push(`/checkout/${giftId}/payment`);
    } catch (err) {
      setContinuing(false);
      if (isWrapped && ['story_unavailable', 'wish_required', 'vibe_required', 'together_story_unsupported'].includes(err.response?.data?.error)) {
        setPreviewError(wrappedErrorMessage(err, ''));
        return;
      }
      // Direct user bug fix (2026-09-15, live production report — "shows
      // the most generic error ever, user is clueless"): this used to
      // compare `err.response.data.error` against the literal string
      // 'not_editable' — but that raw sentinel is a SERVICE-layer-only
      // value; the controller (lg.checkout.controller.js:203-204) always
      // translates it into a real, readable message before it ever reaches
      // the client ("This checkout can no longer be edited — a payment has
      // already been started for it"). That comparison could never match,
      // so every single failure — a 400 validation message, "This gift is
      // no longer available", the 409 above, a genuine 500 — fell through
      // to the same one generic string, regardless of what actually went
      // wrong. The backend already sends a specific, readable message in
      // `error` for every one of those cases (confirmed by reading the
      // controller directly) — showing it is strictly better than
      // re-deriving a worse version of the same information client-side.
      // The generic fallback is now reserved for what it should always
      // have been: a genuinely unexpected failure with no message at all
      // (a network error, a response with no body).
      setSaveError(err.response?.data?.message || err.response?.data?.error || t('checkout.personalise.error_continue', 'Could not continue, please try again.'));
    }
  }

  // Self Receive + "Nee, ik wil liever direct afrekenen": no personalisation step at all, straight to checkout (once).
  const autoCheckoutRef = useRef(false);
  useEffect(() => {
    if (!form || autoCheckoutRef.current || form.forWhom !== 'myself' || (form.flow !== 'none' && !form.autoCheckout)) return;
    autoCheckoutRef.current = true;
    handleContinue();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once, when the form for this journey is ready
  }, [form]);

  const isLoading = giftLoading || intentStatus === 'loading' || !form;

  if (intentStatus === 'error') {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 px-6 text-center">
        <h1 className="text-sm font-medium">{t('checkout.personalise.start_error', 'Could not start checkout')}</h1>
        <p className="text-sm text-muted-foreground">{t('checkout.personalise.unavailable', 'This gift may no longer be available.')}</p>
        <Link href={`/gift/${giftId}`} className="text-sm text-primary underline">{t('checkout.personalise.back_to_gift', 'Back to Gift')}</Link>
      </div>
    );
  }

  if (isLoading) return <PersonaliseSkeleton />;
  if (form.forWhom === 'myself' && (form.flow === 'none' || form.autoCheckout) && !saveError) return <PersonaliseSkeleton />;

  // UXUI pack visual pass (Checkout mock, "Maak het persoonlijk"): flat
  // sections instead of stacked cards, an outlined two-button "for whom"
  // toggle, radio rows for "when to send", and one full-width sticky button.
  // Everything above this point (intent, form state, saving, validation) is
  // untouched. On desktop the same sections sit in one card beside the order
  // summary sidebar.
  const step = stepOf(form);
  const someone = form.forWhom === 'someone';
  // #24: on the editor the page shows the editor's own heading (Personaliseer jouw Gift Reveal / Maak het persoonlijk) instead of the general one
  const editorStep = step === 'personalise' && hasReveal(form) && !isWrapped;
  const invitationStep = editorStep && isInvitation(form);
  // Self Receive V3: back / cancel from the invitation editor returns to Step 3; nothing unsaved is kept, a saved invitation stays as it was.
  const backToStep3 = () => router.push(`/checkout/${giftId}/payment`);
  const goBack = () => {
    if (invitationStep && form.selfInvite) backToStep3();
    else if (invitationStep && form.inviteStep === 'details') updateForm({ inviteStep: 'front' });
    else if (invitationStep && form.inviteStep === 'front') updateForm({ inviteStep: 'moment' });
    else if (editorStep && !invitationStep && cardTab === 'card') setCardTab('opening');
    else if (step === 'personalise' && someone) setSub('recipient');
    else router.back();
  };
  const stepperSteps = journeySteps({ isGift: someone, flow: form.flow, t });
  // Checkout V7: which of the four pages this is (Recipient | Occasion | Message), for the title and subtitle
  // V9 (3 Dec 2026, Step 2 mock-up): every Step 2 state is titled "Maak het persoonlijk."; only the first choice has the subtitle
  // "Hoe wil je iemand verrassen?" (the two card types). The chosen editor carries its own headings.
  const choosingType = editorStep && form.cardTypesAvailable && !form.cardType;
  const pageKey = step === 'recipient' ? 'recipient'
    : choosingType ? 'choose'
      : invitationStep ? 'invitation'
        : editorStep ? (cardTab === 'card' ? 'message' : 'occasion') : 'personalise';
  const pageSubtitle = pageKey === 'recipient' ? t('pf.recipient.subtitle', 'Choose the recipient and how you want to send the gift.')
    : pageKey === 'choose' ? t('gi.subtitle', 'How would you like to surprise someone?')
      : pageKey === 'occasion' && !form.cardTypesAvailable ? t('pf.co30.occ_subtitle', 'Choose the moment, personalise your card and add a personal message.')
        : pageKey === 'message' && !form.cardTypesAvailable ? t('pf.editor.card_subtitle', 'Add your personal message and an optional video.')
          : null;
  const toggleBase = 'flex h-12 items-center justify-center gap-2 rounded-2xl border text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';
  const toggleOn = 'border-primary bg-accent text-primary';
  const toggleOff = 'border-transparent bg-muted text-navy hover:bg-muted/70';
  const fieldLabel = 'text-[13px] font-bold text-navy';
  const fieldIcon = 'pointer-events-none absolute left-4 top-1/2 size-4.5 -translate-y-1/2 text-navy/50';
  const inputCls = 'h-12 rounded-2xl bg-background px-4 text-base';

  const senderName = session?.user?.user_metadata?.name || session?.user?.user_metadata?.full_name || session?.user?.email || '';
  // Wrapped has its own story preview; the card preview is not offered on the first step (Recipient), only once there is a card to show.
  // Gift Reveal V10 replaced the greeting cards this previewed; the recipient now gets the four-stage Reveal. Kept switched off, not
  // deleted, so a later Reveal preview can reuse the same slots.
  const showPreview = false;
  const occasionRow = form.occasion ? (v10Occasions?.find((o) => o.value === form.occasion) ?? null) : null;
  const occasionLabel = occasionRow ? (locale === 'nl' ? occasionRow.label_nl : occasionRow.label_en) : (occasionOptions.find((o) => o.value === form.occasion)?.label ?? form.occasion ?? '');
  // Gift Flow V4.4 card: the approved texts for the selected occasion, the buyer's edits on top, and what the preview/snapshot use.
  const cardState = resolveCardState(form, occasionRow, locale);
  const classicGift = hasReveal(form) && !isWrapped; // 23 Nov 2026: Self Receive with a chosen personalisation has the same card
  const cardTeaser = classicGift && isInvitation(form) ? {
    // V9: the preview plays the invitation (envelope, front, back, "Bekijk de Gift") and then the Gift
    card_enabled: form.cardEnabled !== false,
    card_copy: null,
    personal_message: null,
    video_message_url: null,
    invitation: invitationView(form.inviteDraft ?? null),
  } : classicGift ? {
    card_enabled: form.cardEnabled !== false,
    card_copy: cardSnapshot(form, occasionRow, locale),
    card_emoji: form.cardEmoji ?? null,
    card_display_name: form.cardName?.trim() || null,
    ...(form.cardEnabled === false ? { personal_message: null, video_message_url: null } : {}),
  } : null;
  // A new occasion refreshes only untouched defaults: an edited opening stays (with an offer to switch), a written message never changes.
  const occasionPatch = (value) => ({
    occasion: value,
    cardSetId: null,
    backVariant: null,
    ...(form.frontEdited ? { frontStale: value !== form.occasion } : { cardFront: null }),
  });
  // "Gift Reveal overslaan" (#24, both editor screens): continue the purchase without Gift Reveal (no card, message or video; the server
  // enforces the same for personalisation_mode "none"). The typed draft is kept for this session in case the buyer comes back.
  // V9: choosing a card type never asks for confirmation and never changes the page; each editor keeps its own content.
  function selectCardType(type) {
    if (form.cardType === type) return;
    updateForm({ cardType: type, inviteNotice: null }, { immediate: true });
  }
  const accountFirstName = (() => {
    const n = session?.user?.user_metadata?.name || session?.user?.user_metadata?.full_name || '';
    return typeof n === 'string' && n.trim() && !n.includes('@') ? n.trim().split(/\s+/)[0].slice(0, 40) : '';
  })();
  const inviteSender = form.senderName?.trim() || accountFirstName;

  function skipCard() {
    setCardEditing(null);
    if (intent?.intent_id) rememberSkippedCard(intent.intent_id, form);
    // a journey from the purchase popup becomes "without Gift Reveal"; an old link without a flow keeps answer 8's card-off behaviour
    handleContinue({ cardEnabled: false, ...(isFlow(form.flow) ? { flow: 'none' } : {}) });
  }

  const cardPreview = showPreview ? <GiftCardPreview form={form} gift={gift} senderName={senderName} locale={locale} /> : null;

  // A change action in the Reveal preview returns to the EXISTING field; "Wijzig Gift" goes back to the Gift/amount selector and keeps
  // this draft (occasion, message, video, recipient) on the same checkout intent when the customer comes back with another amount.
  function handleRevealEdit(kind) {
    const focusIn = (id, selector) => setTimeout(() => {
      const el = document.getElementById(id);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      (selector ? el?.querySelector(selector) : el)?.focus?.({ preventScroll: true });
    }, 60);
    if (kind !== 'gift' && step !== 'personalise') setSub('personalise');
    if (kind === 'invite-front' || kind === 'invite-details') { updateForm({ cardType: CARD_TYPE.INVITATION, inviteStep: kind === 'invite-front' ? 'front' : 'details' }, { immediate: true }); return; }
    if (kind === 'occasion') { setCardTab('opening'); focusIn('checkout-occasion', 'button'); }
    else if (kind === 'message') { setCardTab('card'); setCardEditing('back'); focusIn('personalMessage'); }
    else if (kind === 'video') { setCardTab('card'); focusIn('checkout-video', 'button, input'); }
    else if (kind === 'gift') {
      commitPatch(form);
      try { sessionStorage.setItem(`lg-keep-draft-${giftId}`, '1'); } catch { /* private mode: a new amount then starts a fresh draft */ }
      const credit = intent?.selected_value_cents ?? selectedValueCents;
      router.push(`/gift/${giftId}${credit ? `?amount=${credit}` : ''}`);
    }
  }

  // The occasion choice (V10 picker, or the Give taxonomy list while it is empty): the editor step and guided 2A use the same element.
  const occasionPickerEl = (
    v10Occasions ? (
                  <OccasionPicker
                    occasions={v10Occasions}
                    categories={v10Categories}
                    value={form.occasion}
                    onChange={(value) => updateForm(occasionPatch(value), { immediate: true })}
                    locale={locale}
                    t={t}
                  />
                ) : (
                  // Fallback (no V10 occasions yet): the scrollable list of the Give taxonomy occasions, as before (26 Oct review).
                  <div
                    role="group"
                    aria-label={t('checkout.personalise.occasion', "What's the occasion?")}
                    data-testid="occasion-list"
                    tabIndex={0}
                    className="max-h-[232px] divide-y divide-border overflow-y-auto overscroll-contain rounded-2xl border border-border bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    {occasionOptions.map(({ value, icon, label }) => {
                      const selected = form.occasion === value;
                      return (
                        <button
                          key={value}
                          type="button"
                          onClick={() => updateForm(occasionPatch(value), { immediate: true })}
                          aria-pressed={selected}
                          data-testid={`occasion-${value}`}
                          className={cn(
                            'flex min-h-11 w-full items-center gap-3 px-3.5 py-2 text-left text-[15px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
                            selected ? 'bg-accent font-bold text-primary' : 'font-medium text-navy hover:bg-muted/40'
                          )}
                        >
                          <GiveTaxonomyIcon iconKey={icon} className="size-5 shrink-0" aria-hidden="true" />
                          <span className="min-w-0 flex-1 truncate">{label}</span>
                          {selected ? <Check className="size-4 shrink-0" aria-hidden="true" /> : <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                )
  );

  // On 2/3 the card editor carries the one red primary action itself (Volgende / Opslaan), so the page's own button steps aside.
  const editorOwnsCta = step === 'personalise' && classicGift;
  const continueButton = (
    <Button
      className="h-14 w-full gap-2 rounded-2xl text-base font-bold shadow-md active:scale-[0.98]"
      loading={continuing}
      onClick={handleContinue}
      data-testid="checkout-continue"
    >
      <span>
        {step === 'recipient' && form.flow !== 'none' ? t('checkout.personalise.next_step', 'Continue')
          : t('checkout.personalise.continue_btn', 'Continue to payment')}
      </span>
      {!continuing && <ArrowRight className="size-5" aria-hidden="true" />}
    </Button>
  );

  return (
    <div className="pb-28 lg:pb-12">
      <div className="relative hidden border-b bg-background lg:block">
        <div className="mx-auto flex h-14 max-w-6xl items-center px-8">
          <CheckoutStepper current={step} steps={stepperSteps} />
        </div>
        <CustomerLanguageToggle className="absolute right-8 top-1/2 -translate-y-1/2" />
      </div>

      <main className="mx-auto w-full max-w-6xl lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-10 lg:px-8 lg:py-8">
        <div className="space-y-5 px-6 pb-5 lg:space-y-6 lg:rounded-3xl lg:border lg:border-border/80 lg:bg-card lg:p-8 lg:shadow-xs">
          <FlowHeader onBack={goBack} backLabel={t('pf.back', 'Back')} className="-mx-6 lg:hidden" />
          {/* Checkout V7 (24 Nov 2026): the journey's progress markers on every page, then ONE title + subtitle per page (no eyebrow, no
              second "Make it personal" heading): Recipient = "Voor wie is het cadeau?", editor tab Occasion = "Een bijzonder moment.",
              tab Message = "Maak het persoonlijk.". Desktop shows the same heading next to its back button. */}
          <div className="flex justify-center lg:hidden"><CheckoutStepper current={step} steps={stepperSteps} /></div>
          <div className="flex items-start gap-2" data-testid="checkout-heading" data-page={pageKey}>
            <button
              type="button"
              onClick={goBack}
              aria-label={t('pf.back', 'Back')}
              className="-ml-1 mt-0.5 hidden size-9 shrink-0 items-center justify-center rounded-full text-navy transition hover:bg-muted active:scale-95 lg:flex"
            >
              <ChevronLeft className="size-6" />
            </button>
            <div className="min-w-0 space-y-1">
              <h1 className="text-[28px] font-extrabold leading-[1.1] tracking-tight text-navy lg:text-[30px]" data-testid="checkout-title">
                {pageKey === 'occasion' && !form.cardTypesAvailable ? (
                  <>{t('pf.co30.occ_title_a', 'Make your surprise')} <em className="font-extrabold text-primary">{t('pf.co30.occ_title_b', 'personal.')}</em></>
                ) : pageKey === 'message' || pageKey === 'occasion' || pageKey === 'choose' || pageKey === 'invitation' ? (
                  <>{t('pf.editor.card_title_a', 'Make it')} <em className="font-extrabold text-primary">{t('pf.editor.card_title_b', 'personal.')}</em></>
                ) : pageKey === 'recipient' ? (
                  t('pf.recipient.title', 'Who is the gift for?')
                ) : (
                  t('checkout.personalise.make_personal', 'Make it personal')
                )}
              </h1>
              {pageSubtitle && <p className="text-[15px] leading-snug text-navy/70" data-testid="checkout-subtitle">{pageSubtitle}</p>}
            </div>
          </div>
          {!editorStep && <CheckoutGiftSummary gift={gift} priceOverrideCents={intent?.gift_amount_cents ?? intent?.amount_cents} variant="pill" className="lg:hidden" />}

          <div aria-live="polite" className="space-y-2">
            {confirmRecipient && (
              <p role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
                {t('checkout.personalise.confirm_recipient_notice', 'Please confirm the recipient details before paying.')}
              </p>
            )}
            {lapsed && (
              <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-xs font-semibold text-destructive">
                {t('checkout.personalise.lapsed', 'The scheduled time you picked has passed, please choose a new time before paying.')}
              </p>
            )}
            {occasionRequired && (
              <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-xs font-semibold text-destructive">
                {t('checkout.personalise.occasion_required_banner', 'Please select an occasion before continuing to payment.')}
              </p>
            )}
          </div>

          {/* LocalGifts 1.0: ONE place decides how the gift reaches the recipient - these three options, first on the page. Who it is for
              (someone else / myself) is decided earlier, on the Gift page, and carried by this route (/personalise/now | later | self). */}
          {/* 30 Nov 2026 (brief 02, Step 1): three equal tiles side by side (Link / Mail / Planned Mail), one selected; no extra explanation
              blocks; the fields below are full width. Who it is for (someone else / myself) is decided earlier, on the Gift page. */}
          {form.forWhom === 'someone' && step === 'recipient' && (
            <div className="space-y-3">
              <h3 className="text-[17px] font-extrabold leading-snug text-navy">{t('pf.co30.deliver_title', 'How should the gift reach the recipient?')}</h3>
              <div role="radiogroup" aria-label={t('pf.co30.deliver_title', 'How should the gift reach the recipient?')} className="grid grid-cols-3 gap-2 min-[380px]:gap-2.5" data-testid="recipient-delivery">
                {[
                  { value: 'share', icon: Link2, label: t('pf.co30.link', 'Share yourself'), hint: t('pf.co30.link_hint', 'Get a gift link after payment, to share via WhatsApp or another app.') },
                  { value: 'now', icon: Send, label: t('pf.co30.mail', 'Send now by email'), hint: t('pf.co30.mail_hint', 'We email the gift to the recipient right after payment.') },
                  { value: 'later', icon: CalendarDays, label: t('pf.co30.planned', 'Schedule delivery'), hint: t('pf.co30.planned_hint', 'We email the gift on the date and time you choose.') },
                ].map(({ value, icon: Icon, label, hint }) => {
                  const selected = form.sendWhen === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      data-testid={`delivery-${value}`}
                      onClick={() => updateForm({ sendWhen: value }, { immediate: true })}
                      className={cn(
                        'relative flex min-w-0 flex-col items-start gap-1.5 rounded-2xl border p-2.5 text-left text-navy shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary min-[380px]:p-3',
                        selected ? 'border-primary bg-accent' : 'border-border bg-card hover:border-primary/40'
                      )}
                    >
                      <span className={`absolute right-2 top-2 flex size-4.5 items-center justify-center rounded-full border-2 ${selected ? 'border-primary' : 'border-muted-foreground/40'}`} aria-hidden="true">
                        {selected && <span className="size-2 rounded-full bg-primary" />}
                      </span>
                      <Icon className="size-6 text-primary" strokeWidth={1.8} aria-hidden="true" />
                      <span className="block pr-1 text-[13px] font-extrabold leading-tight min-[380px]:text-sm">{label}</span>
                      <span className="block text-[11px] leading-snug text-muted-foreground min-[380px]:text-xs">{hint}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {wrappedEnabled && form.forWhom === 'someone' && step === 'personalise' && <CardStyleChoice value={form.cardStyle || 'classic'} onChange={(cardStyle) => updateForm({ cardStyle }, { immediate: true })} />}

          {paymentChangedNotice && isWrapped && (
            <p role="alert" className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900" data-testid="wrapped-changed-notice">
              {searchParams.get('story_unavailable') === '1'
                ? t('wrapped.story_unavailable_payment', 'The story you chose is no longer available. Please choose again.')
                : t('wrapped.changed_notice', 'Something about this gift changed. Please check your story and continue again.')}
            </p>
          )}

          {someone || step === 'personalise' ? (
            <>
              {step === 'recipient' && (
              <div className="space-y-3.5 border-t border-border pt-4" data-testid="recipient-fields">
                <div className="space-y-1.5">
                  <label htmlFor="recipientName" className={fieldLabel}>
                    {t('pf.co30.name', 'Recipient name')} {isWrapped ? <span>{t('checkout.personalise.optional', '(optional)')}</span> : <span className="text-destructive">*</span>}
                  </label>
                  <div className="relative">
                    <User className={fieldIcon} aria-hidden="true" />
                    <Input
                      id="recipientName"
                      value={form.recipientName}
                      onChange={(e) => updateForm({ recipientName: e.target.value })}
                      placeholder={t('pf.co30.name_placeholder', 'e.g. Mum, Alex or a friend')}
                      autoComplete="off"
                      aria-invalid={!!errors.recipientName}
                      className={cn(inputCls, 'pl-11')}
                    />
                  </div>
                  <div aria-live="polite">{errors.recipientName && <p className="text-xs font-medium text-destructive">{errors.recipientName}</p>}</div>
                </div>

                {isWrapped && (
                  <div className="space-y-1.5">
                    <label htmlFor="wrappedSenderName" className={fieldLabel}>
                      {t('wrapped.sender_name', 'Your name')} <span className="text-muted-foreground">{t('checkout.personalise.optional', '(optional)')}</span>
                    </label>
                    <Input
                      id="wrappedSenderName"
                      value={wrappedValue.senderName}
                      maxLength={50}
                      onChange={(e) => changeWrapped({ senderName: e.target.value })}
                      placeholder={t('wrapped.sender_name', 'Your name')}
                      className={inputCls}
                    />
                  </div>
                )}

                {form.sendWhen !== 'share' && (
                  <>
                    <div className="space-y-1.5">
                      <label htmlFor="recipientEmail" className={fieldLabel}>
                        {t('pf.co30.email', 'Recipient email')} <span className="text-destructive">*</span>
                      </label>
                      <div className="relative">
                        <Mail className={fieldIcon} aria-hidden="true" />
                        <Input
                          id="recipientEmail"
                          type="email"
                          inputMode="email"
                          autoCapitalize="none"
                          value={form.recipientEmail}
                          onChange={(e) => updateForm({ recipientEmail: e.target.value })}
                          placeholder={t('pf.co30.email_placeholder', 'e.g. name@email.com')}
                          aria-invalid={!!errors.recipientEmail}
                          className={cn(inputCls, 'pl-11')}
                        />
                      </div>
                      <div aria-live="polite">{errors.recipientEmail && <p className="text-xs font-medium text-destructive">{errors.recipientEmail}</p>}</div>
                    </div>

                    {/* Review #5: the address is typed twice (pasting is blocked), so a typo cannot confirm itself. Kept as is. */}
                    <div className="space-y-1.5">
                      <label htmlFor="recipientEmailConfirm" className={fieldLabel}>
                        {t('pf.co30.email_confirm', 'Confirm recipient email')} <span className="text-destructive">*</span>
                      </label>
                      <div className="relative">
                        <Mail className={fieldIcon} aria-hidden="true" />
                        <Input
                          id="recipientEmailConfirm"
                          type="email"
                          inputMode="email"
                          autoComplete="off"
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          value={form.recipientEmailConfirm}
                          onChange={(e) => updateForm({ recipientEmailConfirm: e.target.value, detailsConfirmed: false })}
                          // Typed, not pasted: a copy-pasted typo would otherwise "confirm" itself.
                          onPaste={(e) => e.preventDefault()}
                          onDrop={(e) => e.preventDefault()}
                          placeholder={t('checkout.personalise.confirm_email_placeholder', 'Type it again (pasting is disabled)')}
                          aria-invalid={!!errors.recipientEmailConfirm}
                          className={cn(inputCls, 'pl-11')}
                        />
                      </div>
                      <div aria-live="polite">{errors.recipientEmailConfirm && <p className="text-xs font-medium text-destructive">{errors.recipientEmailConfirm}</p>}</div>
                    </div>
                  </>
                )}

                {/* Planned Mail: date + time. A Gift Calendar date is filled in; the time stays empty so the buyer confirms it. */}
                {form.sendWhen === 'later' && (
                  <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="grid grid-cols-2 gap-3" data-testid="schedule-fields">
                    <div className="min-w-0 space-y-1.5">
                      <label htmlFor="scheduledDate" className={fieldLabel}>{t('pf.co30.date', 'Send date')} <span className="text-destructive">*</span></label>
                      <DatePickerRow
                        id="scheduledDate"
                        icon={Calendar}
                        label={t('pf.co30.date', 'Send date')}
                        placeholder={t('give.occasion.date_placeholder', 'Choose a date')}
                        locale={locale}
                        minDate={new Date().toISOString().slice(0, 10)}
                        maxDate={maxScheduleDate()}
                        value={form.scheduledDate}
                        display={form.scheduledDate ? formatScheduleLabel(form.scheduledDate, '', locale, { today: t('checkout.personalise.today', 'Today'), tomorrow: t('checkout.personalise.tomorrow', 'Tomorrow') }) : null}
                        onChange={(v) => updateForm({ scheduledDate: v }, { immediate: true })}
                        className="h-12 rounded-2xl px-3"
                      />
                    </div>
                    <div className="min-w-0 space-y-1.5">
                      <label htmlFor="scheduledTime" className={fieldLabel}>{t('pf.co30.time', 'Time')} <span className="text-destructive">*</span></label>
                      <TimePickerRow
                        id="scheduledTime"
                        icon={Clock}
                        label={t('pf.co30.time', 'Time')}
                        placeholder={t('give.occasion.time_placeholder', 'Choose a time')}
                        clearLabel={t('give.occasion.clear', 'Clear')}
                        value={form.scheduledTime}
                        onChange={(v) => updateForm({ scheduledTime: v }, { immediate: true })}
                        className="h-12 rounded-2xl px-3"
                      />
                    </div>
                    <div aria-live="polite" className="col-span-2">
                      {errors.scheduledAt && <p className="text-xs font-medium text-destructive">{errors.scheduledAt}</p>}
                    </div>
                    <div className="col-span-2">
                      <DeliveryBatchNote scheduledAt={combineScheduledAt(form.scheduledDate, form.scheduledTime)} />
                    </div>
                  </motion.div>
                )}
              </div>
              )}

              {step === 'personalise' && (
              <>
              {/* Occasion (Gift Reveal V10): optional, the universal occasion is selected by default; it sets page 1 of the recipient's Reveal.
                  #24: for the card editor it sits inside 1/2 Opening ("Kies de gelegenheid"); Wrapped keeps it here. */}
              {isWrapped && (
              <div className="scroll-mt-24 space-y-2.5" id="checkout-occasion">
                <div className="space-y-0.5">
                  <h3 className={fieldLabel}>{t('checkout.personalise.occasion', "What's the occasion?")}</h3>
                  <p className="text-xs text-muted-foreground">{t('checkout.personalise.occasion_optional_hint', 'Optional. Any occasion works too.')}</p>
                </div>
                {occasionPickerEl}
                <div aria-live="polite">{errors.occasion && <p className="text-xs font-medium text-destructive">{errors.occasion}</p>}</div>
              </div>
              )}

              {isWrapped ? (
              <>
<div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="personalMessage" className={fieldLabel}>
                    {t('checkout.personalise.message', 'Personal message')} <span>{t('checkout.personalise.optional', '(optional)')}</span>
                  </label>
                  <span className="text-xs text-muted-foreground" aria-live="polite">{form.personalMessage.length}/{isWrapped ? 280 : 500}</span>
                </div>
                <Textarea
                  id="personalMessage"
                  maxLength={isWrapped ? 280 : 500}
                  value={form.personalMessage}
                  onChange={(e) => updateForm({ personalMessage: e.target.value })}
                  rows={4}
                  placeholder={t('checkout.personalise.message_placeholder', 'Write a message to make your gift extra special…')}
                  className="resize-none rounded-2xl bg-background px-4 py-3 text-base placeholder:text-muted-foreground/60"
                />
              </div>

              <div id="checkout-video" className="scroll-mt-24">
              <VideoMessageUpload
                intentId={intent?.intent_id}
                value={form.videoMessageUrl}
                onChange={(url) => updateForm({ videoMessageUrl: url }, { immediate: true })}
              />
              </div>

                            </>
              ) : choosingType ? (
                /* V9 (3 Dec 2026): no saved selection yet - the two card types, none preselected, and the existing skip */
                <CardTypeChooser value={null} onChange={selectCardType} t={t} onSkip={skipCard} />
              ) : (
                <>
                {form.cardTypesAvailable && !form.selfInvite && <CardTypeChooser variant="compact" value={form.cardType} onChange={selectCardType} t={t} />}
                {isInvitation(form) ? (
                  <CheckoutInvitationEditor
                    form={form}
                    update={updateForm}
                    gift={gift}
                    t={t}
                    locale={locale}
                    senderName={inviteSender}
                    signedIn={!!session}
                    signInHref={`/sign-in?next=${encodeURIComponent(typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search}` : `/checkout/${giftId}/personalise/now`)}`}
                    onPreview={() => setRevealOpen(true)}
                    onFinish={() => handleContinue({ cardEnabled: true })}
                    onSkip={skipCard}
                    finishing={continuing}
                    finishLabel={form.selfInvite ? t('srv3.save', 'Save invitation') : null}
                    onCancel={form.selfInvite ? backToStep3 : null}
                  />
                ) : (
                <CardEditor
                  form={form}
                  update={updateForm}
                  state={cardState}
                  locale={locale}
                  t={t}
                  tab={cardTab}
                  setTab={setCardTab}
                  editing={cardEditing}
                  setEditing={setCardEditing}
                  senderFallback={senderName}
                  videoSlot={(
                    <div id="checkout-video" className="scroll-mt-24">
                      <VideoMessageUpload
                        intentId={intent?.intent_id}
                        value={form.videoMessageUrl}
                        onChange={(url) => updateForm({ videoMessageUrl: url }, { immediate: true })}
                      />
                    </div>
                  )}
                  onPreview={() => setRevealOpen(true)}
                  onNext={() => handleContinue({ cardEnabled: true })}
                  onSkip={skipCard}
                  nextLoading={continuing}
                  nextLabel={form.cardTypesAvailable ? t('gi.finish', 'Continue to Step 3') : null}
                  openingTop={(
                    <div className="scroll-mt-24 space-y-2.5" id="checkout-occasion">
                      <h3 className="sr-only">{t('pf.editor.occasion_title', 'Choose the occasion')}</h3>
                      {occasionPickerEl}
                      <div aria-live="polite">{errors.occasion && <p className="text-xs font-medium text-destructive">{errors.occasion}</p>}</div>
                    </div>
                  )}
                  openingBelow={(
                    /* Answer 6 (19 Nov 2026) + 30 Nov 2026: "Samen genieten van dit cadeau" below the card; ticking it offers the six
                       "giver joins" texts, exactly as "Ik doe mee" did. */
                    <label className="flex cursor-pointer items-start gap-3 px-1 py-1" data-testid="giver-joins">
                      <input
                        type="checkbox"
                        className="mt-0.5 size-5 shrink-0 accent-primary"
                        checked={!!form.giverJoins}
                        onChange={(e) => updateForm({ giverJoins: e.target.checked, ...(form.frontEdited ? {} : { cardSetId: null, backVariant: null }) }, { immediate: true })}
                        data-testid="giver-joins-toggle"
                      />
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5 text-sm font-bold text-navy"><Users className="size-4.5 text-primary" aria-hidden="true" />{t('pf.co30.together', 'Enjoy this Gift together')}</span>
                        <span className="block text-[13px] leading-snug text-muted-foreground">{t('pf.co30.together_hint', 'Tick this if you will use this Gift together.')}</span>
                      </span>
                    </label>
                  )}
                />
                )}
                </>
              )}

              {isWrapped && (
                <WrappedPersonalise
                  value={wrappedValue}
                  onChange={changeWrapped}
                  goals={giveTaxonomyForWrapped?.goals ?? []}
                  vibes={wrappedVibes}
                  vibesLoading={vibesLoading}
                  canAnother={canAnother}
                  onAnother={handleAnotherStory}
                  anotherBusy={anotherBusy}
                  anotherNotice={anotherNotice}
                  togetherError={togetherError}
                  options={wrappedDraft?.options}
                  locale={locale}
                  t={t}
                  vibeError={errors.vibe || vibeContextError}
                  previewError={previewError}
                  onPreview={handlePreviewWrapped}
                  previewing={previewing}
                  hideSenderName
                  recipientName={form.recipientName}
                  hasMessage={!!form.personalMessage}
                  hasVideo={!!form.videoMessageUrl}
                />
              )}

              </>
              )}

            </>
          ) : step === 'review' ? (
            /* For myself (a journey from before the 23 Nov 2026 purchase flow) */
            <>
            <div className="flex items-start gap-3 rounded-xl bg-accent px-4 py-3.5">
              <Sparkles className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-navy">{t('checkout.personalise.self_title', 'Treating yourself?')}</h3>
                <p className="text-[13px] leading-relaxed text-navy/80">
                  {t('checkout.personalise.self_notice', 'Your Gift will be available immediately after payment.')}{' '}
                  {t('checkout.personalise.self_notice_2', 'It will be saved straight to your account so you can open and enjoy it whenever you’re ready.')}
                </p>
              </div>
            </div>
            {/* Answer 6 (19 Nov 2026): a Gift for yourself may carry one of the three approved self texts. */}
            <fieldset className="space-y-2" data-testid="self-text-choice">
              <legend className="mb-1 text-sm font-bold text-navy">{t('giftflow.self_text_title', 'Your card text')}</legend>
              {SELF_SETS.map((setId) => {
                const f = frontOf(setId, locale);
                const on = (form.cardSetId ?? 'LG-S01') === setId;
                return (
                  <label key={setId} className={cn('flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 transition-colors', on ? 'border-primary bg-accent/60' : 'border-border hover:bg-muted/40')}>
                    <input type="radio" name="self-text" className="mt-1 size-4 shrink-0 accent-primary" checked={on} onChange={() => updateForm({ cardSetId: setId }, { immediate: true })} data-testid={`self-text-${setId}`} />
                    <span className="min-w-0 text-[13px] leading-snug text-navy">
                      {f?.kicker && <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">{f.kicker}</span>}
                      <span className="block font-bold">{f?.headline?.filter(Boolean).join(' ')}</span>
                      {f?.closing && <span className="block text-navy/75">{f.closing}</span>}
                    </span>
                  </label>
                );
              })}
            </fieldset>
            </>
          ) : null}

          <div aria-live="assertive">
            {saveError && (
              <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-xs font-semibold text-destructive">{saveError}</p>
            )}
          </div>
        </div>

        {/* Desktop sidebar */}
        <div className="hidden lg:block">
          <div className="sticky top-24 max-h-[calc(100dvh-7rem)] space-y-4 overflow-y-auto pr-1">
            {cardPreview}
            <div className="space-y-5 rounded-3xl border border-border/80 bg-card p-6 shadow-xs">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('checkout.personalise.order_summary', 'Order Summary')}</h3>
              <CheckoutGiftSummary gift={gift} priceOverrideCents={intent?.gift_amount_cents ?? intent?.amount_cents} creditValueCents={intent?.selected_value_cents} />
              <div className="border-t border-border pt-4">
                <CheckoutPriceBreakdown intent={intent} t={t} />
              </div>
              {!editorOwnsCta && continueButton}
              <p className="flex items-center justify-center gap-1.5 pt-1 text-xs text-muted-foreground">
                <Lock className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{t('checkout.payment.secure_mollie', 'Pay securely via Mollie')}</span>
              </p>
            </div>
          </div>
        </div>
      </main>

      {/* Sticky bottom button (phone) — the mock's single "Ga naar afrekenen" */}
      <div className={`fixed inset-x-0 bottom-0 z-20 bg-background px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 lg:hidden ${editorOwnsCta ? 'hidden' : ''}`}>
        <div className="mx-auto flex max-w-lg items-center gap-2.5">
          {showPreview && (
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              aria-label={t('checkout.personalise.preview_open', 'Preview the card')}
              className="flex h-14 shrink-0 items-center justify-center gap-1.5 rounded-2xl border border-border bg-background px-4 text-sm font-semibold text-navy transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Eye className="size-4.5" aria-hidden="true" /> {t('checkout.personalise.preview_short', 'Preview')}
            </button>
          )}
          <div className="min-w-0 flex-1">{continueButton}</div>
        </div>
      </div>

      {/* Phone: the same live preview in a sheet. Closing it just hides it. */}
      {previewStory && <WrappedStoryPlayer story={previewStory} mode="preview" onClose={() => setPreviewStory(null)} />}
      <RevealPreviewOverlay
        open={revealOpen}
        onClose={() => setRevealOpen(false)}
        onEdit={handleRevealEdit}
        form={form}
        gift={gift}
        creditCents={intent?.selected_value_cents ?? selectedValueCents}
        occasionRow={occasionRow}
        senderName={form.senderName || senderName}
        locale={locale}
        t={t}
        cardTeaser={cardTeaser}
      />
      {showPreview && (
        <div className="lg:hidden">
          <Sheet open={previewOpen} onOpenChange={setPreviewOpen}>
            <SheetContent aria-describedby={undefined}>
              <SheetHeader>
                <SheetTitle className="text-lg font-extrabold">{t('checkout.personalise.preview_title', 'Card preview')}</SheetTitle>
                <button type="button" onClick={() => setPreviewOpen(false)} aria-label={t('checkout.personalise.preview_close', 'Close')} className="flex size-9 items-center justify-center rounded-full bg-muted transition-colors hover:bg-muted/70">
                  <X className="size-4" />
                </button>
              </SheetHeader>
              <SheetBody className="p-5"><GiftCardPreview form={form} gift={gift} senderName={senderName} locale={locale} showTitle={false} /></SheetBody>
              <SheetFooter>
                <Button className="h-12 w-full rounded-full font-bold" size="lg" onClick={() => setPreviewOpen(false)}>
                  {t('checkout.personalise.preview_back', 'Back to editing')}
                </Button>
              </SheetFooter>
            </SheetContent>
          </Sheet>
        </div>
      )}
    </div>
  );
}
