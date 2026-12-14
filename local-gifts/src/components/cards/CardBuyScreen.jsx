'use client';

/**
 * Review-doc item 6 ("LG Card") — the customer-facing purchase flow.
 * Deliberately a SINGLE screen, not the 3-step Personalise→Payment split
 * the normal Gift checkout uses — PersonaliseScreen.jsx is hard-tied to a
 * `giftId` (URL scheme, sessionStorage key, intent body field) at every
 * layer, confirmed before building this; a card has no giftId at all
 * (just a fixed `value_cents`), so reusing that component directly would
 * mean rewiring its core identity, not just its data source. This screen
 * collects everything (value, gift/self, recipient, message, buyer email)
 * then creates the intent and pays in one action — the backend still
 * re-validates everything at pay time, same as the gift flow's own
 * commit-time re-checks.
 *
 * UXUI pack §16 ("Language") — direct user request, a real, significant
 * gap found during a dedicated Language parity sweep: every `t('cards.buy.X',
 * fallback)` call in this file had a REAL key that simply didn't exist in
 * either lib/i18n/en.js or lib/i18n/nl.js — every string silently fell
 * through to its English-only inline fallback regardless of locale, for a
 * Dutch user too. On top of that, roughly a dozen more strings here never
 * went through `t()` at all (plain hardcoded JSX text). Both are now fixed
 * — a real `cards.buy.*` block exists in both dictionaries with genuine NL
 * translations, and every remaining hardcoded string is wrapped. This flow
 * only became meaningfully more reachable once Discover's own LG Card tab
 * was added — worth fixing properly now rather than leaving a widely-used
 * screen effectively English-only.
 */
import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Image from 'next/image';
import { CONSUMER_LOGO } from '@/lib/brandAssets';
import { motion } from 'motion/react';
import { Gift, User, Mail, Sparkles, Heart, CreditCard, ArrowRight, Loader2, Check, AlertCircle } from 'lucide-react';
import { PageHeader } from '@/components/customer/PageHeader';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { useLocalization } from '@/providers/LocalizationProvider';
import { formatEuro } from '@/lib/formatCustomer';
import { VideoMessageUpload } from '@/components/checkout/VideoMessageUpload';
import {
  useCardDenominationsQuery,
  useCreateCardCheckoutIntent,
  usePayCardCheckoutIntent,
} from '@/hooks/useLgCard';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function CardBuyScreen() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t, locale } = useLocalization();
  const { session } = useCustomerAuth();

  const { data: denominations, isLoading: denomsLoading } = useCardDenominationsQuery();
  const createIntent = useCreateCardCheckoutIntent();
  const payIntent = usePayCardCheckoutIntent();

  // Direct user request — a value clicked on Discover's LG Card tab
  // (`/cards?value=<cents>`) arrives here pre-selected. Never trusted
  // blindly: `queryParamValueCents` below only resolves once the real
  // denominations list has loaded AND the requested value is confirmed to
  // be one of them — an arbitrary/stale query param (or one for a
  // denomination the admin has since retired) silently falls through to
  // "nothing selected" instead of pre-checking a chip that doesn't
  // actually exist. Derived directly during render (not synced via a
  // setState-in-effect, which this codebase's own lint rules flag as a
  // real anti-pattern) — `userSelectedValueCents` only tracks an explicit
  // click on a denomination chip; `valueCents` itself is the one combined
  // value every other line below already reads.
  const [userSelectedValueCents, setValueCents] = useState(null);
  const requestedValueCents = Number(searchParams.get('value')) || null;
  const queryParamValueCents = requestedValueCents && denominations?.some((d) => d.value_cents === requestedValueCents) ? requestedValueCents : null;
  const valueCents = userSelectedValueCents ?? queryParamValueCents;
  // Direct user bug report — "Total" was showing `valueCents` (what the
  // card is WORTH, e.g. €10 credit) instead of `priceCents` (what the
  // customer actually PAYS, e.g. €9 on a promo denomination) — Mollie's own
  // payment page already charges the correct €9, so this was a real
  // display-only bug, not a pricing bug. The denomination chips themselves
  // already show both (the "Pay €9" sub-label), this just derives the same
  // selected denomination's real price for the summary/total rows.
  const selectedDenomination = (denominations ?? []).find((d) => d.value_cents === valueCents);
  const priceCents = selectedDenomination?.price_cents ?? valueCents;
  const [isGift, setIsGift] = useState(true);
  const [recipientName, setRecipientName] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [personalMessage, setPersonalMessage] = useState('');
  const [videoMessageUrl, setVideoMessageUrl] = useState('');
  const [buyerEmail, setBuyerEmail] = useState(session?.user?.email ?? '');
  const [buyerName, setBuyerName] = useState(session?.user?.user_metadata?.name ?? '');
  const [error, setError] = useState(null);

  const isSubmitting = createIntent.isPending || payIntent.isPending;

  async function handleSubmit() {
    setError(null);

    if (!valueCents) {
      setError(t('cards.buy.value_required', 'Choose a card value'));
      return;
    }
    const email = buyerEmail.trim();
    if (!email || !EMAIL_RE.test(email)) {
      setError(t('cards.buy.email_error', 'A valid email address is required'));
      return;
    }
    if (isGift) {
      const recEmail = recipientEmail.trim();
      if (!recEmail || !EMAIL_RE.test(recEmail)) {
        setError(t('cards.buy.recipient_email_error', 'A valid recipient email is required'));
        return;
      }
      if (!recipientName.trim()) {
        setError(t('cards.buy.recipient_name_error', 'Enter a recipient name'));
        return;
      }
    }

    try {
      const intent = await createIntent.mutateAsync({
        value_cents: valueCents,
        buyer_email: email,
        buyer_name: buyerName.trim() || undefined,
        is_gift: isGift,
        recipient_name: isGift ? recipientName.trim() : undefined,
        recipient_email: isGift ? recipientEmail.trim() : undefined,
        personal_message: personalMessage.trim() || undefined,
        video_message_url: isGift ? (videoMessageUrl.trim() || undefined) : undefined,
        delivery_mode: 'now',
        locale,
      });

      const payResult = await payIntent.mutateAsync(intent.intent_id);
      if (payResult.checkoutUrl) {
        window.location.href = payResult.checkoutUrl;
        return;
      }
      router.push(`/cards/thank-you?payment_id=${payResult.payment_id}`);
    } catch (err) {
      setError(err.response?.data?.message || t('cards.buy.generic_error', 'Could not start checkout, please try again.'));
    }
  }

  return (
    <div className="pb-32 lg:pb-12">
      <PageHeader onBack={() => router.back()}>
        <h1 className="text-center text-sm font-semibold">{t('cards.buy.title', 'LocalGifts Card')}</h1>
      </PageHeader>

      {/* Direct user report — this screen had no desktop layout at all, just
          the mobile `max-w-lg` column centered on a wide viewport with huge
          empty margins either side. Matches the exact two-column desktop
          pattern PersonaliseScreen.jsx (the normal Gift checkout) already
          established: a `max-w-5xl` grid, main content + a 380px sticky
          "Order Summary" sidebar replacing the floating bottom bar, not a
          new layout style invented for this one screen. */}
      <main className="mx-auto w-full max-w-5xl lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-8 lg:px-8 lg:py-6">
      <div className="space-y-6 px-4 py-5 lg:p-0">
        {/* Interactive Virtual Gift Card Mockup */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#1E110D] via-[#2F1518] to-[#C91A2B] p-6 text-white shadow-xl ring-1 ring-white/10 transition-transform duration-300">
          <div className="pointer-events-none absolute -right-12 -top-12 size-48 rounded-full bg-white/[0.08] blur-2xl" />
          <div className="pointer-events-none absolute -bottom-16 -left-16 size-48 rounded-full bg-[#C91A2B]/40 blur-3xl" />
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-white/10 via-transparent to-transparent" />

          <div className="relative flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Image src={CONSUMER_LOGO.dark} alt="LocalGifts" width={1421} height={326} priority className="h-auto w-[72px]" />
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white/90 backdrop-blur-xs">
                {t('cards.buy.badge', 'Gift Card')}
              </span>
            </div>
            <div className="flex size-7 items-center justify-center rounded-full bg-white/10 text-white/90">
              <CreditCard className="size-4" />
            </div>
          </div>

          <div className="relative my-7">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-white/70">{t('cards.buy.card_balance', 'Card Balance')}</p>
            <div className="mt-1 flex items-baseline gap-2">
              <motion.span
                key={valueCents ?? 'none'}
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="text-4xl font-extrabold tracking-tight text-white drop-shadow-sm font-sans"
              >
                {valueCents ? formatEuro(valueCents) : '€0'}
              </motion.span>
              {!valueCents && (
                <span className="text-xs text-white/70 font-medium">{t('cards.buy.select_value_below', 'Select a value below')}</span>
              )}
            </div>
          </div>

          <div className="relative flex items-end justify-between border-t border-white/15 pt-3 text-xs text-white/80">
            <div className="min-w-0 pr-2">
              <p className="truncate text-[11px] font-semibold text-white">
                {isGift
                  ? (recipientName.trim() ? t('cards.buy.for_name', 'For: {name}').replace('{name}', recipientName.trim()) : t('cards.buy.for_someone_special', 'For someone special'))
                  : t('cards.buy.for_myself', 'For myself')}
              </p>
              <p className="text-[10px] text-white/60">{t('cards.buy.valid_locations', 'Valid across participating locations')}</p>
            </div>
            <div className="flex items-center gap-1 text-[11px] font-semibold shrink-0 text-white/90">
              <Sparkles className="size-3 text-amber-300" />
              <span>{t('cards.buy.digital_card', 'Digital card')}</span>
            </div>
          </div>
        </div>

        {/* Denominations Selector */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <label className="text-sm font-bold text-foreground flex items-center gap-1">
              <span>{t('cards.buy.pick_value', 'Choose a card value')}</span>
              <span className="text-destructive">*</span>
            </label>
            {valueCents && (
              <span className="text-xs font-semibold text-primary">
                {t('cards.buy.value_selected', '{amount} selected').replace('{amount}', formatEuro(valueCents))}
              </span>
            )}
          </div>

          {denomsLoading ? (
            <div className="grid grid-cols-4 gap-2.5">
              {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-16 rounded-2xl" />)}
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-2.5">
              {(denominations ?? []).map((d) => {
                const isSelected = valueCents === d.value_cents;
                return (
                  <motion.button
                    key={d.value_cents}
                    type="button"
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => setValueCents(d.value_cents)}
                    className={`relative flex flex-col items-center justify-center gap-0.5 rounded-2xl border py-3 px-2 text-sm font-extrabold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                      isSelected
                        ? 'border-primary bg-primary/10 text-primary shadow-xs ring-1 ring-primary/40'
                        : 'border-border/80 bg-card text-foreground hover:border-primary/40 hover:bg-muted/40 shadow-2xs'
                    }`}
                  >
                    {isSelected && (
                      <span className="absolute -top-1.5 -right-1.5 flex size-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xs">
                        <Check className="size-2.5 stroke-[3]" />
                      </span>
                    )}
                    <span className="text-base tracking-tight">{formatEuro(d.value_cents)}</span>
                    {d.price_cents !== d.value_cents && (
                      <span className="rounded-full bg-primary/15 px-1.5 py-0.2 text-[9px] font-semibold text-primary">
                        {t('cards.buy.pay', 'Pay')} {formatEuro(d.price_cents)}
                      </span>
                    )}
                  </motion.button>
                );
              })}
            </div>
          )}
        </div>

        {/* Gift vs Myself Toggle */}
        <div className="grid grid-cols-2 p-1.5 rounded-2xl bg-muted/60 border border-border/60">
          <button
            type="button"
            onClick={() => setIsGift(true)}
            className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs sm:text-sm font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              isGift ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Gift className={`size-4 ${isGift ? 'text-primary' : ''}`} aria-hidden="true" />
            <span>{t('cards.buy.send_as_gift', 'Send as a gift')}</span>
          </button>
          <button
            type="button"
            onClick={() => setIsGift(false)}
            className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs sm:text-sm font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              !isGift ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <User className={`size-4 ${!isGift ? 'text-primary' : ''}`} aria-hidden="true" />
            <span>{t('cards.buy.for_myself', 'For myself')}</span>
          </button>
        </div>

        {/* Recipient Details Card */}
        {isGift ? (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="rounded-3xl border border-border/80 bg-card p-5 space-y-4 shadow-xs">
            <div className="flex items-center gap-2 border-b border-border/50 pb-3">
              <span className="flex size-7 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Heart className="size-3.5" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-foreground">{t('cards.buy.recipient_details', 'Recipient Details')}</h3>
                <p className="text-[11px] text-muted-foreground">{t('cards.buy.recipient_details_sub', 'They will receive the digital card via email')}</p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="recipientName" className="text-xs font-semibold text-foreground/90">
                {t('cards.buy.recipient_name', "Recipient's name")} <span className="text-destructive">*</span>
              </label>
              <div className="relative">
                <User className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
                <Input
                  id="recipientName"
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  placeholder={t('cards.buy.recipient_name_placeholder', 'e.g. Emma')}
                  className="pl-10 rounded-xl"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="recipientEmail" className="text-xs font-semibold text-foreground/90">
                {t('cards.buy.recipient_email', "Recipient's email")} <span className="text-destructive">*</span>
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
                <Input
                  id="recipientEmail"
                  type="email"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="emma@example.com"
                  className="pl-10 rounded-xl"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="personalMessage" className="text-xs font-semibold text-foreground/90">
                  {t('cards.buy.message', 'Personal message')}{' '}
                  <span className="font-normal text-muted-foreground">({t('cards.buy.optional', 'optional')})</span>
                </label>
                <span className="text-[11px] text-muted-foreground">{personalMessage.length}/250</span>
              </div>
              <textarea
                id="personalMessage"
                maxLength={250}
                value={personalMessage}
                onChange={(e) => setPersonalMessage(e.target.value)}
                rows={3}
                className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm shadow-2xs outline-none transition-all focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-primary/20 placeholder:text-muted-foreground/60 resize-none"
                placeholder={t('cards.buy.message_placeholder', 'Write something nice…')}
              />
            </div>

            <VideoMessageUpload
              value={videoMessageUrl}
              onChange={setVideoMessageUrl}
            />
          </motion.div>
        ) : (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="rounded-3xl border border-primary/20 bg-gradient-to-br from-primary/[0.04] to-transparent p-5 space-y-2 shadow-xs">
            <div className="flex items-center gap-2">
              <span className="flex size-7 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Sparkles className="size-3.5" />
              </span>
              <h3 className="text-sm font-bold text-foreground">{t('cards.buy.treating_yourself', 'Treating yourself?')}</h3>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {t('cards.buy.self_notice', 'Your LocalGifts Card will be added directly to your account immediately after payment. Ready to spend whenever you like!')}
            </p>
          </motion.div>
        )}

        {/* Buyer Email Card */}
        <div className="rounded-3xl border border-border/80 bg-card p-5 space-y-3.5 shadow-xs">
          <div className="flex items-center gap-2 border-b border-border/50 pb-3">
            <span className="flex size-7 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Mail className="size-3.5" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-foreground">{t('cards.buy.your_email', 'Your email (receipt)')}</h3>
              <p className="text-[11px] text-muted-foreground">{t('cards.buy.email_receipt_sub', 'Order confirmation & payment receipt will be sent here')}</p>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="relative">
              <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
              <Input
                id="buyerEmail"
                type="email"
                value={buyerEmail}
                onChange={(e) => setBuyerEmail(e.target.value)}
                placeholder="you@example.com"
                className="pl-10 rounded-xl"
              />
            </div>
          </div>
        </div>

        {error && (
          <div role="alert" className="flex items-center gap-2 rounded-2xl bg-destructive/10 p-3.5 text-xs font-semibold text-destructive">
            <AlertCircle className="size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Desktop sidebar — same "sticky Order Summary replaces the floating
          bottom bar" shape as PersonaliseScreen.jsx's own desktop sidebar. */}
      <div className="hidden lg:block">
        <div className="sticky top-20 space-y-4">
          <div className="rounded-3xl border border-border/80 bg-card p-5 shadow-xs space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('cards.buy.order_summary', 'Order Summary')}</h3>
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">{t('cards.buy.card_value', 'Card value')}</span>
              <span className="font-semibold text-foreground">{valueCents ? formatEuro(valueCents) : '—'}</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">{isGift ? t('cards.buy.send_as_gift', 'Send as a gift') : t('cards.buy.for_myself', 'For myself')}</span>
              <span className="font-semibold text-foreground truncate max-w-45">{isGift ? (recipientName.trim() || '—') : t('cards.buy.title', 'LocalGifts Card')}</span>
            </div>
            <div className="border-t border-border/60 pt-3 flex items-center justify-between text-sm">
              <span className="font-semibold text-muted-foreground">{t('cards.buy.total', 'Total')}</span>
              <span className="text-xl font-extrabold text-foreground">{priceCents ? formatEuro(priceCents) : '—'}</span>
            </div>
            {error && (
              <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive">{error}</p>
            )}
            <Button
              className="w-full h-12 rounded-xl text-base font-bold shadow-md transition-all hover:scale-[1.01] active:scale-[0.98]"
              disabled={isSubmitting || !valueCents}
              onClick={handleSubmit}
            >
              {isSubmitting ? (
                <span className="flex items-center justify-center gap-2">
                  <Loader2 className="size-4 animate-spin" />
                  <span>{t('cards.buy.processing', 'Processing…')}</span>
                </span>
              ) : (
                <span className="flex items-center justify-center gap-2">
                  <span>{t('cards.buy.continue', 'Continue to payment')}</span>
                  <ArrowRight className="size-4" />
                </span>
              )}
            </Button>
          </div>
        </div>
      </div>
      </main>

      {/* Floating Bottom Sticky Bar (mobile only — the desktop sidebar above replaces it) */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border/80 bg-background/90 px-4 py-3.5 backdrop-blur-md shadow-xl lg:hidden">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{t('cards.buy.total', 'Total')}</p>
            <p className="text-xl font-extrabold text-foreground">
              {priceCents ? formatEuro(priceCents) : '—'}
            </p>
          </div>
          <Button
            className="flex-1 max-w-xs h-12 rounded-xl text-base font-bold shadow-md transition-all hover:scale-[1.02] active:scale-[0.98]"
            disabled={isSubmitting || !valueCents}
            onClick={handleSubmit}
          >
            {isSubmitting ? (
              <span className="flex items-center gap-2">
                <Loader2 className="size-4 animate-spin" />
                <span>{t('cards.buy.processing', 'Processing…')}</span>
              </span>
            ) : (
              <span className="flex items-center justify-center gap-2">
                <span>{t('cards.buy.continue', 'Continue to payment')}</span>
                <ArrowRight className="size-4" />
              </span>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
