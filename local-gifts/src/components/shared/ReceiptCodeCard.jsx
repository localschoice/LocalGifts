'use client';

/**
 * Gift security (client brief "Secure Gift Delivery & Claim", approved 7 Dec 2026): the sender's Receipt code of a Gift they share
 * themselves, on the thank-you page and the Given detail. The code is shown on its own with "Copy code"; the share buttons (GiftShareLink,
 * ShareActions) never put it in the message. Shown while the code waits to be used; after the Gift was opened with it, or saved, only the
 * state. `onRenew` (Given only, signed-in sender) adds "New code" with a confirmation: the old code and every device session stop working.
 *
 * receipt = { state: 'active'|'opened'|'locked'|'none'|'saved'|'unavailable', code, can_renew } from the server.
 */
import { useState } from 'react';
import { Check, Copy, KeyRound, Loader2, RefreshCw } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';

const formatCode = (code) => (code && code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code ?? '');
const outline = 'inline-flex h-11 items-center justify-center gap-2 rounded-2xl border border-border bg-background px-4 text-sm font-semibold text-navy transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:opacity-60';

export function ReceiptCodeCard({ receipt, onRenew = null, showGivenHint = false, className = '' }) {
  const { t } = useLocalization();
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [renewing, setRenewing] = useState(false);
  const [renewError, setRenewError] = useState(null);
  const [renewedNote, setRenewedNote] = useState(false);
  if (!receipt || receipt.state === 'unavailable') return null;
  const { state, code } = receipt;
  const canRenew = !!onRenew && receipt.can_renew;

  async function copy() {
    setCopyFailed(false);
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyFailed(true);
    }
  }

  async function renew() {
    setRenewing(true);
    setRenewError(null);
    try {
      await onRenew();
      setRenewedNote(true);
      setConfirming(false);
    } catch (err) {
      setRenewError(err?.response?.data?.error === 'already_saved' ? t('rc.renew_saved') : t('rc.renew_failed'));
    } finally {
      setRenewing(false);
    }
  }

  const stateNote = { opened: t('rc.opened'), locked: t('rc.locked'), none: t('rc.none'), saved: t('rc.saved') }[state];

  return (
    <section data-testid="receipt-code-card" data-state={state} className={`rounded-2xl border border-primary/20 bg-accent/50 p-4 ${className}`}>
      <h3 className="flex items-center gap-2 text-sm font-bold text-navy">
        <KeyRound className="size-4 text-primary" aria-hidden="true" />
        {t('rc.label')}
      </h3>
      {state === 'active' && code ? (
        <>
          <p className="mt-2 select-all text-center font-mono text-[34px] font-extrabold tracking-[0.18em] text-navy" data-testid="receipt-code-value" aria-label={code.split('').join(' ')}>
            {formatCode(code)}
          </p>
          <div className="mt-2 flex justify-center">
            <button type="button" onClick={copy} className={outline} data-testid="receipt-code-copy">
              {copied ? <Check className="size-4 text-primary" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
              {copied ? t('rc.copied') : t('rc.copy')}
            </button>
          </div>
          <p className="sr-only" aria-live="polite">{copied ? t('rc.copied') : ''}</p>
          {copyFailed && <p className="mt-2 text-center text-xs text-destructive" role="alert">{t('rc.copy_failed')}</p>}
          <p className="mt-3 text-center text-xs leading-snug text-muted-foreground" data-testid="receipt-code-separate">{t('rc.separate')}</p>
          {showGivenHint && <p className="mt-1 text-center text-xs leading-snug text-muted-foreground">{t('rc.also_given')}</p>}
          {renewedNote && <p className="mt-2 text-center text-xs font-semibold text-navy" role="status">{t('rc.renewed')}</p>}
        </>
      ) : (
        stateNote && <p className="mt-1.5 text-[13px] leading-snug text-navy/80" data-testid="receipt-code-state">{stateNote}</p>
      )}

      {canRenew && !confirming && (
        <div className="mt-3 flex justify-center">
          <button type="button" onClick={() => { setConfirming(true); setRenewError(null); }} className={outline} data-testid="receipt-code-new">
            <RefreshCw className="size-4" aria-hidden="true" />
            {state === 'none' ? t('rc.add') : t('rc.new')}
          </button>
        </div>
      )}
      {canRenew && confirming && (
        <div className="mt-3 rounded-xl border border-border bg-background p-3" role="group" aria-labelledby="receipt-code-confirm-title" data-testid="receipt-code-confirm">
          <p id="receipt-code-confirm-title" className="text-sm font-bold text-navy">{t('rc.confirm_title')}</p>
          <p className="mt-1 text-xs leading-snug text-muted-foreground">{t('rc.confirm_body')}</p>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => setConfirming(false)} className={`${outline} flex-1`} disabled={renewing}>{t('rc.cancel')}</button>
            <button
              type="button"
              onClick={renew}
              disabled={renewing}
              data-testid="receipt-code-confirm-yes"
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-primary px-4 text-sm font-bold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:opacity-70"
            >
              {renewing && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {renewing ? t('rc.renewing') : t('rc.confirm_yes')}
            </button>
          </div>
        </div>
      )}
      {renewError && <p className="mt-2 text-center text-xs text-destructive" role="alert" data-testid="receipt-code-renew-error">{renewError}</p>}
    </section>
  );
}
