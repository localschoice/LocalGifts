'use client';

/**
 * Review #30 - the Coming Soon notification sign-up. Email required, first name optional, explicit consent, validated, no
 * account/location/category asked. The backend keeps one row per email and answers the same for a repeat sign-up. Wording is the
 * handoff's website.coming_soon.* copy; what was typed stays in place when sending fails.
 */
import { useId, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, ArrowRight, Check, Loader2 } from 'lucide-react';
import { lgCustomerApi } from '@/services/customerApi';
import { useLocalization } from '@/providers/LocalizationProvider';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const INPUT = 'h-12 w-full rounded-lg border-0 bg-white px-4 text-[16px] text-neutral-900 placeholder:text-neutral-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

export function EarlyAccessForm() {
  const { t, locale } = useLocalization();
  const uid = useId();
  const [email, setEmail] = useState('');
  const [firstName, setFirstName] = useState('');
  const [consent, setConsent] = useState(false);
  const [trap, setTrap] = useState('');
  const [state, setState] = useState('idle'); // idle | sending | done | already
  const [emailSent, setEmailSent] = useState(false); // true only when the email service accepted the confirmation
  const [error, setError] = useState('');
  const c = (n) => t(`website.coming_soon.${n}`);

  async function submit(e) {
    e.preventDefault();
    const trimmed = email.trim();
    if (!EMAIL_RE.test(trimmed)) return setError(c('061'));
    if (!consent) return setError(c('062'));
    setError('');
    setState('sending');
    try {
      const res = await lgCustomerApi.earlyAccess({ email: trimmed, first_name: firstName.trim() || undefined, locale, consent: true, website: trap });
      setEmailSent(res?.data?.email_sent === true);
      setState(res?.data?.status === 'already_subscribed' ? 'already' : 'done');
    } catch (err) {
      const fields = err?.response?.data?.errors;
      setError(fields?.email ? c('061') : fields?.consent ? c('062') : c('063'));
      setState('idle');
    }
  }

  // The confirmation replaces the form on the same page (no redirect).
  if (state === 'already' || state === 'done') {
    return (
      <div role="status" data-testid={state === 'done' ? 'early-access-success' : 'early-access-already'} className="flex max-w-md items-start gap-2.5 rounded-xl border border-white/25 bg-black/40 px-4 py-3.5 text-white backdrop-blur-sm">
        <Check className="mt-0.5 size-4 shrink-0 text-emerald-400" strokeWidth={2.5} aria-hidden="true" />
        <div className="text-[15px] font-semibold leading-snug">
          <p>{state === 'done' ? c('060') : t('cs.form.already', "You're already on the list!")}</p>
          {emailSent && <p data-testid="early-access-email-sent" className="mt-1 text-sm font-normal text-white/85">{t('cs.form.ok_sent', "We've sent you a confirmation email.")}</p>}
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="w-full max-w-md space-y-2.5" data-testid="early-access-form">
      <label htmlFor={`${uid}-email`} className="sr-only">{c('004')}</label>
      <input id={`${uid}-email`} type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={c('004')} aria-invalid={!!error} className={INPUT} />

      <label htmlFor={`${uid}-name`} className="sr-only">{c('005')}</label>
      <input id={`${uid}-name`} type="text" autoComplete="given-name" maxLength={80} value={firstName} onChange={(e) => setFirstName(e.target.value)} placeholder={c('005')} className={INPUT} />

      {/* honeypot - real people never see or fill this */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>Website <input tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} /></label>
      </div>

      <label className="flex cursor-pointer items-start gap-2.5 py-1 text-sm leading-snug text-white/95">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="early-access-consent" className="mt-0.5 size-5 shrink-0 rounded accent-[var(--color-primary,#d30014)]" />
        <span>{c('006')} <Link href="/profile/privacy-policy" target="_blank" className="underline underline-offset-2">{c('007')}</Link></span>
      </label>

      <button type="submit" disabled={state === 'sending'} className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary px-5 text-[15px] font-semibold text-primary-foreground shadow-md transition hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-900 active:scale-[0.99] disabled:opacity-70">
        {state === 'sending'
          ? <><Loader2 className="size-4 animate-spin" aria-hidden="true" /> {t('cs.form.sending', 'One moment…')}</>
          : <>{c('008')} <ArrowRight className="size-4" aria-hidden="true" /></>}
      </button>

      {error && (
        <p role="alert" data-testid="early-access-error" className="flex items-center gap-1.5 text-[13px] text-amber-200">
          <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />{error}
        </p>
      )}

      <p className="pt-1 text-sm leading-snug text-white/90">{c('009')}<br />{c('010')}</p>

      <ul className="space-y-1.5 pt-2 text-[15px]">
        {['011', '012', '013'].map((n) => (
          <li key={n} className="flex items-center gap-2.5">
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary"><Check className="size-3 text-white" strokeWidth={3.5} aria-hidden="true" /></span>
            {c(n)}
          </li>
        ))}
      </ul>
    </form>
  );
}
