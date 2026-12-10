'use client';

/**
 * Haarlem pilot Q04 (10 Dec 2026): "Af en toe iets leuks van [zaaknaam]?" under the redemption success, on the customer's own phone.
 * No frequency preselected; the email field and the unchecked consent box (client's exact text) appear only after a positive
 * frequency. "Liever niet" stores a refusal (signed-in owner) and shares nothing; "Overslaan / sluiten" is a skip (30-day cooldown).
 * The redemption itself never waits for this card.
 */
import { useState } from 'react';
import { Check, Mail, X } from 'lucide-react';
import { lgCustomerApi } from '@/services/customerApi';
import { consentCopy } from '@/lib/i18n/consent';

const OPTIONS = ['weekly', 'monthly', 'quarterly', 'none'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * @param {object} props
 * @param {object} props.offer      q04 from POST .../redemption-confirmed
 * @param {string} [props.instanceId]
 * @param {string} [props.revealToken]
 * @param {string|null} props.sessionId
 * @param {string} props.locale
 * @param {(state: string) => void} [props.onSettled] 'skipped' | 'refused' | 'pending' | 'active'
 */
export function ContactPermissionCard({ offer, instanceId, revealToken, sessionId, locale, onSettled }) {
  const t = consentCopy(locale);
  const business = offer.business_name;
  const [choice, setChoice] = useState(null);
  const [email, setEmail] = useState(offer.prefill_email ?? '');
  const [agreed, setAgreed] = useState(false);
  const [state, setState] = useState('ask'); // ask | sending | refused | pending | active | closed
  const [error, setError] = useState(null);
  const [emailFailed, setEmailFailed] = useState(false);

  const api = instanceId
    ? { question: (b) => lgCustomerApi.myGiftContactQuestion(instanceId, b), consent: (b) => lgCustomerApi.myGiftContactConsent(instanceId, b) }
    : { question: (b) => lgCustomerApi.revealContactQuestion(revealToken, b), consent: (b) => lgCustomerApi.revealContactConsent(revealToken, b) };

  function answerNo(action) {
    api.question({ action, session_id: sessionId }).catch(() => {});
    setState(action === 'refused' ? 'refused' : 'closed');
    onSettled?.(action);
  }

  async function submit(e) {
    e.preventDefault();
    if (!EMAIL_RE.test(email.trim())) { setError('errEmail'); return; }
    if (!agreed) { setError('errConsent'); return; }
    setError(null);
    setState('sending');
    try {
      const { data } = await api.consent({ email: email.trim(), frequency: choice, consent: true, locale, session_id: sessionId });
      setEmailFailed(data?.emailSent === false);
      setState(data?.status === 'active' ? 'active' : 'pending');
      onSettled?.(data?.status === 'active' ? 'active' : 'pending');
    } catch {
      setState('ask');
      setError('errGeneric');
    }
  }

  if (state === 'closed') return null;

  const shell = 'w-full rounded-2xl border border-border bg-card p-5 text-left shadow-sm';

  if (state === 'refused') {
    return (
      <section className={shell} data-testid="q04-card" data-state="refused" aria-live="polite">
        <p className="text-base font-bold text-navy">{t('cc.q04.refusedTitle')}</p>
        <p className="mt-1 text-sm text-muted-foreground">{t('cc.q04.refusedBody', { business })}</p>
      </section>
    );
  }

  if (state === 'pending' || state === 'active') {
    return (
      <section className={shell} data-testid="q04-card" data-state={state} aria-live="polite">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent" aria-hidden="true">
            {state === 'active' ? <Check className="size-5 text-primary" strokeWidth={3} /> : <Mail className="size-5 text-primary" />}
          </span>
          <div className="min-w-0">
            {state === 'active' ? (
              <>
                <p className="text-base font-bold text-navy">{t('cc.q04.activeTitle', { business })}</p>
                <p className="mt-1 text-sm text-muted-foreground">{t('cc.q04.activeBody')}</p>
              </>
            ) : (
              <>
                <p className="text-base font-bold text-navy">{t('cc.q04.pendingTitle')}</p>
                <p className="mt-1 text-sm text-foreground">{t('cc.q04.pendingBody')}</p>
                <p className="mt-2 text-xs text-muted-foreground">{t('cc.q04.pendingNote')}</p>
                {emailFailed && <p className="mt-2 text-xs text-destructive" data-testid="q04-email-failed">{t('cc.q04.emailFailed')}</p>}
              </>
            )}
          </div>
        </div>
      </section>
    );
  }

  const positive = choice && choice !== 'none';
  return (
    <section className={shell} data-testid="q04-card" data-state="ask" aria-labelledby="q04-title">
      <div className="flex items-start justify-between gap-2">
        <h2 id="q04-title" className="text-lg font-bold leading-snug text-navy">{t('cc.q04.title', { business })}</h2>
        <button
          type="button"
          onClick={() => answerNo('skipped')}
          aria-label={t('cc.q04.skip')}
          className="-mr-2 -mt-1 flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          data-testid="q04-close"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{t('cc.q04.intro', { business })}</p>

      <form onSubmit={submit} noValidate className="mt-3">
        <fieldset>
          <legend className="sr-only">{t('cc.q04.legend')}</legend>
          <div className="space-y-1">
            {OPTIONS.map((opt) => (
              <label key={opt} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2 hover:bg-muted/50">
                <input
                  type="radio"
                  name="q04-frequency"
                  value={opt}
                  checked={choice === opt}
                  onChange={() => { setChoice(opt); setError(null); if (opt === 'none') answerNo('refused'); }}
                  className="size-4 accent-primary"
                  data-testid={`q04-option-${opt}`}
                />
                <span className="text-sm font-medium text-foreground">{t(opt === 'none' ? 'cc.freq.none' : `cc.freq.${opt}`)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {positive && (
          <div className="mt-3 space-y-3" data-testid="q04-email-step">
            <label className="block">
              <span className="sr-only">{t('cc.q04.email')}</span>
              <input
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t('cc.q04.email')}
                className="h-12 w-full rounded-xl border border-input bg-background px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                data-testid="q04-email"
                aria-invalid={error === 'errEmail'}
              />
            </label>
            <p className="text-xs text-muted-foreground">{t('cc.q04.share', { business })}</p>
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => { setAgreed(e.target.checked); setError(null); }}
                className="mt-0.5 size-5 shrink-0 accent-primary"
                data-testid="q04-consent"
              />
              <span className="text-sm text-foreground" data-testid="q04-consent-text">{offer.consent_text?.[locale === 'en' ? 'en' : 'nl'] ?? t('cc.q04.consent', { business })}</span>
            </label>
            {error && <p role="alert" className="text-sm text-destructive" data-testid="q04-error">{t(`cc.q04.${error}`)}</p>}
            <button
              type="submit"
              disabled={state === 'sending'}
              className="flex h-12 w-full items-center justify-center rounded-xl bg-primary px-4 text-base font-bold text-primary-foreground shadow-sm disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
              data-testid="q04-submit"
            >
              {t('cc.q04.submit')}
            </button>
            <p className="text-center text-xs text-muted-foreground">{t('cc.q04.anytime')}</p>
          </div>
        )}
      </form>

      <button
        type="button"
        onClick={() => answerNo('skipped')}
        className="mt-3 flex min-h-11 w-full items-center justify-center text-sm font-medium text-muted-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        data-testid="q04-skip"
      >
        {t('cc.q04.skip')}
      </button>
    </section>
  );
}
