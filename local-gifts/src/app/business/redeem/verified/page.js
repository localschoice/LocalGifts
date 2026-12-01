'use client';

import { LG_CARD_ENABLED } from '@/lib/featureFlags';

/**
 * redeem.verified (spec §8.1-§8.3, TASK 14). Rule 54: verification checks
 * ownership/payment/status/expiry BEFORE showing any redemption action —
 * every negative state below (not-found, wrong-location, expired,
 * already-redeemed/terminal) is derived straight from the CHECK step's own
 * `live_eligibility`/`status`/`redeemable_here` fields, so an ineligible
 * gift never even reaches a confirm button in the first place. Only a
 * genuinely redeemable gift renders the Value/Offer confirm UI.
 *
 * Rule 59 ("block every second attempt and show the original redemption
 * receipt") is satisfied by this same ordering for the common case — an
 * already-`redeemed` gift is caught right here, before any redeem call is
 * even attempted, and its last-known state (from the check response) is
 * shown as the "receipt". A genuine RACE (another staff member redeems it
 * in the window between this check and a confirm tap) still reaches the
 * server, which correctly rejects it — see the confirm handler below for
 * how that fallback case is handled, and the real, disclosed limitation on
 * what data is available for it (BACKEND/API_DOCS_LG.md §11's note: the
 * redeem endpoint's `409` rejection body carries no instance snapshot).
 */
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'motion/react';
import { AlertCircle } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useRedeemAuth } from '@/hooks/useRedeemAuth';
import { useRedeemGift } from '@/hooks/useRedeem';
import { useRedeemFlowStore } from '@/stores/redeemFlowStore';
import { NEGATIVE_STATE as NEGATIVE_KEYS, negativeCopy, money } from '@/lib/constants/redeem';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

// motion.dev, direct user request (2026-09-22) — shared entrance variants,
// same shape used across the rest of this app.
const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
};
const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.06 } },
};

function NegativeState({ stateKey, onPrimary, onSecondary }) {
  const { t } = useBusinessLocalization();
  const copy = negativeCopy(t, stateKey in NEGATIVE_KEYS ? stateKey : 'not_found');
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
      className="flex flex-col items-center gap-3 rounded-lg border border-border bg-card p-6 text-center"
      data-testid="redeem-negative"
      data-state={stateKey}
    >
      <AlertCircle className="size-8 text-destructive" />
      <h2 className="text-base font-semibold text-navy">{copy.title}</h2>
      <div className="flex w-full flex-col gap-2">
        {copy.primaryAction && (
          <Button variant="outline" onClick={onPrimary}>
            {copy.primaryAction}
          </Button>
        )}
        {copy.secondaryAction && (
          <Button variant="ghost" onClick={onSecondary}>
            {copy.secondaryAction}
          </Button>
        )}
      </div>
    </motion.div>
  );
}

export default function RedeemVerifiedPage() {
  const { t } = useBusinessLocalization();
  const router = useRouter();
  const auth = useRedeemAuth();
  const { giftIdPublic, checkData, setRedeemResult } = useRedeemFlowStore();
  const redeemGift = useRedeemGift(auth.locationId, auth.authHeaders);
  const [amountInput, setAmountInput] = useState('');
  const [showReceipt, setShowReceipt] = useState(false);
  // #11 duplicate protection. One Idempotency-Key per confirm attempt, kept until the server gives a definite answer, so a repeated
  // tap or a "Try again" after a lost response replays the first result instead of deducting again. `submittingRef` blocks a second
  // tap in the same frame (isPending only flips on the next render). `transientError` = no definite answer: retry with the same key.
  const attemptKeyRef = useRef(null);
  const submittingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [transientError, setTransientError] = useState(false);

  useEffect(() => {
    if (!giftIdPublic) router.replace('/business/redeem');
  }, [giftIdPublic, router]);

  if (!giftIdPublic) return null;

  function scanAnother() {
    useRedeemFlowStore.getState().reset();
    router.push('/business/redeem');
  }

  // ── Not found ──────────────────────────────────────────────────────────
  if (!checkData) {
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={t('redeem.common.title', 'Redeem')} backHref="/business/redeem" />
        <div className="p-4">
          <NegativeState stateKey="not_found" onPrimary={() => router.push('/business/redeem')} onSecondary={scanAnother} />
        </div>
      </div>
    );
  }

  const isValue = checkData.type === 'value';
  const isOffer = checkData.type === 'offer';
  // Review-doc item 6 ("LG Card") — a card has no gift_title field at all
  // (unlike a real Gift) — real bug, direct user report: the expired/
  // terminal "receipt" views below used to render it blank for a card.
  const displayTitle = checkData.is_lg_card ? t('redeem.verified.lgCardTitle', 'LocalGifts Card') : checkData.gift_title;

  // Review-doc item 6 ("LG Card") — direct user report: checked BEFORE the
  // generic redeemable_here/wrong_location branch below, since a card
  // genuinely has no "home location" to be wrong about — this is a
  // distinct, more specific reason (the location's own "Accept LG Card"
  // setting is off), with its own CTA straight to where a staff member can
  // actually fix it.
  if (checkData.is_lg_card && checkData.accepts_lg_card === false) {
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={t('redeem.common.title', 'Redeem')} backHref="/business/redeem" />
        <div className="p-4">
          <NegativeState stateKey="not_accepted" onPrimary={() => router.push(LG_CARD_ENABLED ? '/business/more/lg-card' : '/business/redeem')} onSecondary={scanAnother} />
        </div>
      </div>
    );
  }

  // ── Wrong location / expired / terminal (rules 54, 59) ─────────────────
  if (!checkData.redeemable_here) {
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={t('redeem.common.title', 'Redeem')} backHref="/business/redeem" />
        <div className="p-4">
          <NegativeState stateKey="wrong_location" onPrimary={() => router.push('/business/redeem')} onSecondary={scanAnother} />
        </div>
      </div>
    );
  }
  if (checkData.live_eligibility === 'expired') {
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={t('redeem.common.title', 'Redeem')} backHref="/business/redeem" />
        <div className="space-y-3 p-4">
          <NegativeState stateKey="expired" onPrimary={() => setShowReceipt((v) => !v)} onSecondary={scanAnother} />
          <AnimatePresence>
            {showReceipt && (
              <motion.dl
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.25, ease: 'easeOut' }}
                className="space-y-2 rounded-lg border border-border bg-card p-4 text-sm"
              >
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">{t('redeem.verified.gift', 'Gift')}</dt>
                  <dd className="text-navy">{displayTitle}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">{t('redeem.verified.expired', 'Expired')}</dt>
                  <dd className="text-navy">{checkData.expires_at ? new Date(checkData.expires_at).toLocaleString() : '—'}</dd>
                </div>
              </motion.dl>
            )}
          </AnimatePresence>
        </div>
      </div>
    );
  }
  if (checkData.live_eligibility === 'not_yet_delivered') {
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={t('redeem.common.title', 'Redeem')} backHref="/business/redeem" />
        <div className="p-4">
          <NegativeState stateKey="not_yet_delivered" onPrimary={() => router.push('/business/redeem')} onSecondary={scanAnother} />
        </div>
      </div>
    );
  }
  // Review #10 - Admin marked this Gift / business NOT_REDEEMABLE: staff must not redeem it.
  if (checkData.live_eligibility === 'not_redeemable') {
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={t('redeem.common.title', 'Redeem')} backHref="/business/redeem" />
        <div className="p-4">
          <NegativeState stateKey="invalid_status" onPrimary={scanAnother} onSecondary={scanAnother} />
        </div>
      </div>
    );
  }
  if (checkData.live_eligibility === 'refund_locked') {
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={t('redeem.common.title', 'Redeem')} backHref="/business/redeem" />
        <div className="p-4">
          <NegativeState stateKey="refund_locked" onPrimary={scanAnother} onSecondary={scanAnother} />
        </div>
      </div>
    );
  }
  if (checkData.live_eligibility === 'terminal') {
    const alreadyRedeemed = checkData.status === 'redeemed';
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={t('redeem.common.title', 'Redeem')} backHref="/business/redeem" />
        <div className="space-y-3 p-4">
          <NegativeState
            stateKey={alreadyRedeemed ? 'already_redeemed' : 'invalid_status'}
            onPrimary={() => setShowReceipt((v) => !v)}
            onSecondary={scanAnother}
          />
          <AnimatePresence>
            {showReceipt && (
              // The redeem endpoint's own rejection response carries no
              // instance snapshot (a real, confirmed gap — see
              // API_DOCS_LG.md §11) — this "receipt" is the last-known state
              // from the CHECK step itself, the best available substitute,
              // not the original transaction's exact amount/timestamp.
              <motion.dl
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.25, ease: 'easeOut' }}
                className="space-y-2 rounded-lg border border-border bg-card p-4 text-sm"
              >
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">{t('redeem.verified.gift', 'Gift')}</dt>
                  <dd className="text-navy">{displayTitle}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">{t('redeem.verified.status', 'Status')}</dt>
                  <dd className="text-navy">{checkData.status}</dd>
                </div>
                {isValue && (
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">{t('redeem.verified.remainingBalance', 'Remaining balance')}</dt>
                    <dd className="text-navy">{money(checkData.balance_cents)}</dd>
                  </div>
                )}
              </motion.dl>
            )}
          </AnimatePresence>
        </div>
      </div>
    );
  }

  // ── Redeemable — the real verification + confirm UI ─────────────────────
  const amountCentsFromInput = Math.round(Number(amountInput) * 100);
  const validAmount = isValue && amountCentsFromInput > 0 && amountCentsFromInput <= (checkData.balance_cents ?? 0);
  const newBalance = isValue ? (checkData.balance_cents ?? 0) - (Number.isFinite(amountCentsFromInput) ? amountCentsFromInput : 0) : null;

  async function confirm() {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setTransientError(false);
    attemptKeyRef.current ??= crypto.randomUUID();
    const amountCents = isValue ? amountCentsFromInput : null;
    // expected_balance_cents: the balance this confirmation was based on. If another redemption changed it meanwhile (a second
    // device, a resent request), the server refuses instead of deducting again.
    const payload = { gift_id_public: giftIdPublic, ...(isValue ? { amount_cents: amountCents, expected_balance_cents: checkData.balance_cents ?? 0 } : {}) };
    const giftTitle = displayTitle;
    let outcome = null;
    try {
      for (let tries = 0; tries < 6; tries += 1) {
        try {
          const data = await redeemGift.mutateAsync({ payload, idempotencyKey: attemptKeyRef.current });
          outcome = { ok: true, status: data.status, balance_cents: data.balance_cents, redeemed_cents: data.redeemed_cents ?? amountCents, isValue, giftTitle };
          break;
        } catch (err) {
          const status = err.response?.status;
          const body = err.response?.data ?? {};
          // The first request with this key is still being processed: wait for its result (same key), never send a new one.
          if (status === 409 && body.error === 'request_in_progress' && tries < 5) {
            await new Promise((r) => setTimeout(r, 1200));
            continue;
          }
          if (status === 409 && body.reason) {
            const alreadyProcessed = body.reason === 'already_redeemed' || body.reason === 'balance_changed';
            outcome = { ok: false, alreadyProcessed, reason: body.reason, giftTitle };
          } else if (status === 404) {
            outcome = { ok: false, alreadyProcessed: false, reason: 'not_found', giftTitle };
          }
          break; // network error, 5xx, 429, still in progress: no definite answer, handled below
        }
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
    if (!outcome) {
      setTransientError(true); // the key stays, so "Try again" can only ever complete this same redemption once
      return;
    }
    attemptKeyRef.current = null;
    setRedeemResult(outcome);
    router.push('/business/redeem/success');
  }

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title={t('redeem.common.title', 'Redeem')} backHref="/business/redeem" />

      <motion.div variants={staggerContainer} initial="hidden" animate="visible" className="space-y-4 p-4">
        <motion.div variants={fadeUp} className="rounded-lg border border-border bg-card p-4">
          <p className="text-sm font-semibold text-navy">{displayTitle}</p>
          <p className="text-xs text-muted-foreground">
            {checkData.is_lg_card ? t('redeem.verified.typeLgCard', 'LG Card') : isValue ? t('redeem.verified.typeValue', 'Value') : t('redeem.verified.typeOffer', 'Offer')} · {checkData.gift_id_public}
          </p>
        </motion.div>

        <motion.dl variants={fadeUp} className="space-y-2 rounded-lg border border-border bg-card p-4 text-sm">
          {checkData.recipient_name && (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">{t('redeem.verified.recipient', 'Recipient')}</dt>
              <dd className="text-navy">{checkData.recipient_name}</dd>
            </div>
          )}
          {checkData.location_name && (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">{t('redeem.verified.location', 'Location')}</dt>
              <dd className="text-navy">{checkData.location_name}</dd>
            </div>
          )}
          {checkData.expires_at && (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">{t('redeem.verified.validUntil', 'Valid until')}</dt>
              <dd className="text-navy">{new Date(checkData.expires_at).toLocaleDateString()}</dd>
            </div>
          )}
          {isOffer && checkData.offer_conditions && (
            <div className="flex justify-between gap-3">
              <dt className="shrink-0 text-muted-foreground">{t('redeem.verified.conditions', 'Conditions')}</dt>
              <dd className="text-right text-navy">{checkData.offer_conditions}</dd>
            </div>
          )}
          {isOffer && <div className="text-xs text-muted-foreground">{t('redeem.verified.offerOnceNotice', 'This Offer can be redeemed once, in full.')}</div>}
          {/* Rule 60 — a Value gift shows balance; an Offer NEVER shows a balance row, no markup at all. */}
          {isValue && (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">{t('redeem.verified.currentBalance', 'Current balance')}</dt>
              <dd className="font-semibold text-navy">{money(checkData.balance_cents)}</dd>
            </div>
          )}
        </motion.dl>

        {isValue && (
          <motion.div variants={fadeUp} className="space-y-1.5">
            <label htmlFor="amount" className="text-xs font-medium text-navy">
              {t('redeem.verified.amountToRedeem', 'Amount to redeem')}
            </label>
            <Input
              id="amount"
              type="number"
              min="0.01"
              step="0.01"
              max={(checkData.balance_cents / 100).toFixed(2)}
              value={amountInput}
              disabled={submitting || transientError}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder={(checkData.balance_cents / 100).toFixed(2)}
            />
            <button
              type="button"
              disabled={submitting || transientError}
              onClick={() => setAmountInput((checkData.balance_cents / 100).toFixed(2))}
              className="text-xs font-medium text-primary underline-offset-2 hover:underline"
            >
              {t('redeem.verified.useFullBalancePrefix', 'Use full balance')} ({money(checkData.balance_cents)})
            </button>
            <AnimatePresence>
              {amountInput && (
                <motion.p
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  className="text-xs text-muted-foreground"
                >
                  {t('redeem.verified.newBalanceAfter', 'New balance after redemption:')} <span className="font-medium text-navy">{money(Math.max(newBalance, 0))}</span>
                </motion.p>
              )}
              {amountInput && !validAmount && (
                <motion.p
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  className="text-xs text-destructive"
                >
                  {t('redeem.verified.amountExceedsPrefix', 'Amount cannot exceed')} {money(checkData.balance_cents)}.
                </motion.p>
              )}
            </AnimatePresence>
          </motion.div>
        )}

        {transientError && (
          <div role="alert" data-testid="redeem-transient-error" className="flex gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-left">
            <AlertCircle className="mt-0.5 size-5 shrink-0 text-destructive" />
            <div>
              <p className="text-sm font-semibold text-destructive">{t('redeem.failed.title', 'Redemption failed')}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{t('redeem.failed.transientBody', 'The redemption could not be confirmed. Try again: the Gift is never charged twice.')}</p>
            </div>
          </div>
        )}

        <motion.div variants={fadeUp}>
          <Button
            onClick={confirm}
            data-testid="redeem-confirm"
            disabled={submitting || redeemGift.isPending || (isValue && !validAmount)}
            aria-busy={submitting}
            className="w-full"
          >
            {submitting
              ? t('redeem.verified.redeeming', 'Redeeming…')
              : transientError
                ? t('redeem.failed.retry', 'Try again')
                : t('redeem.verified.confirmRedemption', 'Confirm redemption')}
          </Button>
        </motion.div>
      </motion.div>
    </div>
  );
}
