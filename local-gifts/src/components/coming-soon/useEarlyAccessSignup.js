'use client';

/**
 * The Coming Soon notification sign-up (review #30), shared by both Coming Soon pages: the full page's EarlyAccessForm and the one-screen
 * page. Email required, first name optional, explicit consent, honeypot. The backend keeps one row per email and answers the same for a
 * repeat sign-up; what was typed stays in place when sending fails. Error wording is the handoff's website.coming_soon.* copy.
 */
import { useState } from 'react';
import { lgCustomerApi } from '@/services/customerApi';
import { useLocalization } from '@/providers/LocalizationProvider';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function useEarlyAccessSignup() {
  const { t, locale } = useLocalization();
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
    return undefined;
  }

  return { email, setEmail, firstName, setFirstName, consent, setConsent, trap, setTrap, state, emailSent, error, submit };
}
