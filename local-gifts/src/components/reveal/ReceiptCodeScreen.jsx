'use client';

/**
 * Gift security (client brief "Secure Gift Delivery & Claim", approved 7 Dec 2026): the one screen in front of the existing Reveal of a
 * Gift the buyer shared themselves. One accessible numeric field (six visual slots), paste, clear errors and "No code? Ask the sender."
 * No account needed. A correct code gives this device a session (lib/giftAccess.js) and the existing Reveal opens; nothing about the Gift
 * (names, message, value, QR) reaches this page before that, the server sends none of it.
 *
 * Copy follows the purchase locale, like the Reveal itself (lib/i18n/receiptcode).
 */
import { useEffect, useId, useRef, useState } from 'react';
import { Gift, ClipboardPaste, Loader2 } from 'lucide-react';
import { FlowHeader } from '@/components/customer/FlowHeader';
import { lgCustomerApi } from '@/services/customerApi';
import { saveGiftAccess } from '@/lib/giftAccess';
import { receiptCopy } from '@/lib/i18n/receiptcode';

const LENGTH = 6;
const digitsOf = (value) => String(value ?? '').replace(/\D/g, '').slice(0, LENGTH);

function errorMessage(err, t) {
  const status = err?.response?.status;
  const body = err?.response?.data ?? {};
  if (status === 400) return t('rc.r_err_format');
  if (status === 401) return body.attempts_left > 0 && body.attempts_left < 3 ? t('rc.r_err_wrong_left', { n: body.attempts_left }) : t('rc.r_err_wrong');
  if (status === 429) return t('rc.r_err_wait', { min: Math.max(1, Math.ceil((body.retry_after_seconds ?? 900) / 60)) });
  if (status === 423) return t('rc.r_err_locked');
  if (status === 410 || status === 404) return t('rc.r_err_unavailable');
  if (status === 409) return t('rc.r_err_saved');
  return t('rc.r_err_generic');
}

export function ReceiptCodeScreen({ token, locale, sessionEnded = false, onVerified }) {
  const t = receiptCopy(locale);
  const [code, setCode] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [focused, setFocused] = useState(false);
  const inputRef = useRef(null);
  const errorId = useId();
  const hintId = useId();
  const canPaste = typeof navigator !== 'undefined' && typeof navigator.clipboard?.readText === 'function';

  useEffect(() => { inputRef.current?.focus({ preventScroll: true }); }, []);

  async function submit(event) {
    event?.preventDefault();
    if (busy) return;
    if (code.length !== LENGTH) { setError(t('rc.r_err_format')); inputRef.current?.focus(); return; }
    setBusy(true);
    setError(null);
    try {
      const { data } = await lgCustomerApi.verifyReceiptCode(token, code);
      saveGiftAccess(token, data);
      await onVerified?.();
    } catch (err) {
      setError(errorMessage(err, t));
      setCode('');
      inputRef.current?.focus();
    } finally {
      setBusy(false);
    }
  }

  async function pasteFromClipboard() {
    try {
      const text = digitsOf(await navigator.clipboard.readText());
      if (text) { setCode(text); setError(null); }
    } catch { /* clipboard refused: the person pastes into the field instead */ }
    inputRef.current?.focus();
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col lg:max-w-xl" data-testid="receipt-code-screen" lang={locale === 'en' ? 'en' : 'nl'}>
      <FlowHeader showLanguage={false} />
      <form onSubmit={submit} className="flex flex-1 flex-col items-center px-6 pb-10 pt-6 text-center lg:justify-center lg:pt-0" noValidate>
        <span className="flex size-20 items-center justify-center rounded-full bg-accent" aria-hidden="true">
          <Gift className="size-9 text-primary" strokeWidth={1.6} />
        </span>
        <h1 className="mt-6 text-[28px] font-extrabold leading-tight tracking-tight text-navy lg:text-4xl" data-testid="receipt-code-title">{t('rc.r_title')}</h1>
        <p className="mt-3 max-w-sm text-base leading-snug text-foreground/80">{t('rc.r_body')}</p>
        {sessionEnded && <p className="mt-3 max-w-sm text-sm leading-snug text-muted-foreground" data-testid="receipt-code-session-ended">{t('rc.r_expired')}</p>}

        <label htmlFor={`${hintId}-input`} className="sr-only">{t('rc.r_field')}</label>
        <div className="relative mt-8 w-full max-w-xs" onClick={() => inputRef.current?.focus()}>
          <div className="grid grid-cols-6 gap-2" aria-hidden="true">
            {Array.from({ length: LENGTH }, (_, i) => {
              const active = focused && (i === code.length || (code.length === LENGTH && i === LENGTH - 1));
              return (
                <span
                  key={i}
                  className={`flex h-14 items-center justify-center rounded-xl border-2 bg-background text-2xl font-extrabold text-navy transition-colors ${error ? 'border-destructive' : active ? 'border-primary' : 'border-border'}`}
                >
                  {code[i] ?? <span className="text-muted-foreground/50">–</span>}
                </span>
              );
            })}
          </div>
          <input
            ref={inputRef}
            id={`${hintId}-input`}
            data-testid="receipt-code-input"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="one-time-code"
            maxLength={LENGTH + 6}
            value={code}
            onChange={(e) => { setCode(digitsOf(e.target.value)); if (error) setError(null); }}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            aria-invalid={!!error}
            aria-describedby={error ? errorId : hintId}
            className="absolute inset-0 h-full w-full cursor-text bg-transparent text-transparent caret-transparent opacity-0 focus:outline-none"
            disabled={busy}
          />
        </div>
        <p id={hintId} className="sr-only">{t('rc.r_device')}</p>
        <p id={errorId} role="alert" aria-live="assertive" className="mt-3 min-h-5 max-w-xs text-sm font-semibold text-destructive" data-testid="receipt-code-error">{error ?? ''}</p>

        {canPaste && (
          <button type="button" onClick={pasteFromClipboard} className="mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="receipt-code-paste">
            <ClipboardPaste className="size-4" aria-hidden="true" />{t('rc.r_paste')}
          </button>
        )}

        <div className="mt-auto w-full max-w-sm pt-8 lg:mt-8">
          <button
            type="submit"
            disabled={busy}
            data-testid="receipt-code-submit"
            className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-6 text-base font-bold text-primary-foreground shadow-sm transition-opacity disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {busy ? t('rc.r_opening') : t('rc.r_open')}
          </button>
          <p className="mt-4 text-sm text-muted-foreground" data-testid="receipt-code-ask">{t('rc.r_no_code')}</p>
          <p className="mt-1 text-xs text-muted-foreground/80">{t('rc.r_device')}</p>
        </div>
      </form>
    </div>
  );
}
