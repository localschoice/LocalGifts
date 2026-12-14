'use client';

/**
 * W04 Contact page. Mockup 04_Contact; exact wording from the website.contact.* copy.
 *
 * Phone and postal address are configuration tokens in the copy: they stay hidden until verified details are set in
 * NEXT_PUBLIC_LG_CONTACT_PHONE / NEXT_PUBLIC_LG_CONTACT_ADDRESS (address lines separated by "|"). The working enquiry channel is the
 * form, which posts to the existing POST /api/contact inbox. It has the same hidden honeypot field as the other public forms, and
 * whatever was typed stays in place when sending fails.
 */
import { useId, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { AlertCircle, ArrowRight, Check, Gift, Loader2, Mail, MapPin, Phone, UserRound } from 'lucide-react';
import { lgCustomerApi } from '@/services/customerApi';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useGiftsLink } from './WebsitePhaseProvider';
import { ActionCard, BUSINESS_LOGIN_HREF, Eyebrow, Title } from './siteUi';
import { serif } from './fonts';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// Contact details confirmed by the client (17 Nov 2026); the env vars can still override them per environment.
const CONTACT_PHONE = process.env.NEXT_PUBLIC_LG_CONTACT_PHONE?.trim() || '085 333 21 15';
const CONTACT_ADDRESS = process.env.NEXT_PUBLIC_LG_CONTACT_ADDRESS?.trim() || 'Herengracht 449A|1017 BS Amsterdam';
const CONTACT_EMAIL = process.env.NEXT_PUBLIC_LG_CONTACT_EMAIL?.trim() || 'info@localgifts.nl';
const INPUT = 'w-full rounded-md border border-neutral-300 bg-white px-4 text-[16px] text-neutral-900 placeholder:text-neutral-400 focus:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 aria-[invalid=true]:border-destructive';

function Field({ id, label, error, children }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[15px] text-navy">{label}</label>
      {children}
      {error && <p role="alert" id={`${id}-error`} className="mt-1.5 text-[13px] font-medium text-destructive">{error}</p>}
    </div>
  );
}

function ContactBlock({ icon: Icon, title, children }) {
  return (
    <div className="flex items-start gap-4">
      <Icon className="size-9 shrink-0 text-primary" strokeWidth={1.4} aria-hidden="true" />
      <div>
        <p className={`${serif.className} text-[17px] font-bold`}>{title}</p>
        {children}
      </div>
    </div>
  );
}

function ContactForm() {
  const { t } = useLocalization();
  const uid = useId();
  const [v, setV] = useState({ name: '', email: '', business: '', question: '' });
  const [trap, setTrap] = useState('');
  const [errors, setErrors] = useState({});
  const [state, setState] = useState('idle'); // idle | sending | done
  const [failed, setFailed] = useState(false);
  const set = (key) => (e) => setV((prev) => ({ ...prev, [key]: e.target.value }));
  const c = (n) => t(`website.contact.${n}`);

  async function submit(e) {
    e.preventDefault();
    const next = {};
    if (!v.name.trim()) next.name = c('022');
    if (!v.email.trim()) next.email = c('022');
    else if (!EMAIL_RE.test(v.email.trim())) next.email = c('023');
    if (!v.question.trim()) next.question = c('022');
    setErrors(next);
    setFailed(false);
    if (Object.keys(next).length) return;

    setState('sending');
    try {
      await lgCustomerApi.contact({ name: v.name.trim(), email: v.email.trim(), business_name: v.business.trim(), message: v.question.trim(), website: trap });
      setState('done');
    } catch {
      setFailed(true); // the form stays as it was, so nothing typed is lost
      setState('idle');
    }
  }

  if (state === 'done') {
    return (
      <div role="status" data-testid="contact-success" className="flex items-center gap-3 rounded-xl bg-primary/5 p-5 text-[16px] font-medium">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="size-4" strokeWidth={3} aria-hidden="true" /></span>
        {c('021')}
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4" data-testid="contact-form">
      <Field id={`${uid}-name`} label={c('008')} error={errors.name}>
        <input id={`${uid}-name`} className={`${INPUT} h-12`} placeholder={c('009')} value={v.name} onChange={set('name')} maxLength={200} autoComplete="name" aria-invalid={!!errors.name} data-testid="contact-name" />
      </Field>
      <Field id={`${uid}-email`} label={c('010')} error={errors.email}>
        <input id={`${uid}-email`} type="email" inputMode="email" className={`${INPUT} h-12`} placeholder={c('011')} value={v.email} onChange={set('email')} maxLength={254} autoComplete="email" aria-invalid={!!errors.email} data-testid="contact-email" />
      </Field>
      <Field id={`${uid}-business`} label={c('012')}>
        <input id={`${uid}-business`} className={`${INPUT} h-12`} placeholder={c('013')} value={v.business} onChange={set('business')} maxLength={200} autoComplete="organization" data-testid="contact-business" />
      </Field>
      <Field id={`${uid}-question`} label={c('014')} error={errors.question}>
        <textarea id={`${uid}-question`} rows={4} className={`${INPUT} py-3`} placeholder={c('015')} value={v.question} onChange={set('question')} maxLength={5000} aria-invalid={!!errors.question} data-testid="contact-question" />
      </Field>

      {/* honeypot - real people never see or fill this */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>Website <input tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} /></label>
      </div>

      {failed && (
        <p role="alert" data-testid="contact-error" className="flex items-center gap-1.5 text-sm font-medium text-destructive">
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />{c('024')}
        </p>
      )}

      <button type="submit" disabled={state === 'sending'} data-testid="contact-submit" className="flex h-12 w-full items-center justify-center gap-2 rounded-md bg-primary text-[16px] font-semibold text-primary-foreground transition hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:opacity-70">
        {state === 'sending'
          ? <><Loader2 className="size-4 animate-spin" aria-hidden="true" /> {c('020')}</>
          : <>{c('016')} <ArrowRight className="size-4" aria-hidden="true" /></>}
      </button>
      <p className="text-center text-sm text-navy"><Link href="/profile/privacy-policy" className="underline underline-offset-2">{c('017')}</Link></p>
    </form>
  );
}

export function ContactPage() {
  const { t } = useLocalization();
  const { live, href: giftsHref } = useGiftsLink();
  const c = (n) => t(`website.contact.${n}`);
  const [signedUpTitle, signedUpAction] = c('018').split(' — ');
  const [giftTitle, giftAction] = c('019').split(' — ');
  const hasDetails = CONTACT_PHONE || CONTACT_ADDRESS || CONTACT_EMAIL;

  return (
    <div data-testid="contact-page">
      <section className="mx-auto w-full max-w-2xl px-5 pb-8 pt-8 sm:px-8 sm:pt-12">
        <Eyebrow>{c('001')}</Eyebrow>
        <Title as="h1" text={c('002')} className="mt-3 text-[40px] sm:text-[56px]" />
        <p className="mt-4 text-lg leading-snug">{c('003')}</p>

        {hasDetails && (
          <div className="mt-6 grid gap-5 sm:grid-cols-2" data-testid="contact-details">
            {CONTACT_PHONE && (
              <ContactBlock icon={Phone} title={c('004')}>
                <a href={`tel:${CONTACT_PHONE.replace(/[^\d+]/g, '')}`} className="text-[15px]">{CONTACT_PHONE}</a>
              </ContactBlock>
            )}
            {CONTACT_EMAIL && (
              <ContactBlock icon={Mail} title={t('website.contact.email_title', 'Email')}>
                <a href={`mailto:${CONTACT_EMAIL}`} className="text-[15px]" data-testid="contact-email-link">{CONTACT_EMAIL}</a>
              </ContactBlock>
            )}
            {CONTACT_ADDRESS && (
              <ContactBlock icon={MapPin} title={c('006')}>
                <p className="whitespace-pre-line text-[15px]">{CONTACT_ADDRESS.split('|').map((line) => line.trim()).join('\n')}</p>
              </ContactBlock>
            )}
          </div>
        )}

        <div className="mt-7"><ContactForm /></div>
      </section>

      <div className="relative h-44 w-full sm:h-56">
        <Image src="/coming-soon/card-local.jpg" alt="" fill sizes="100vw" loading="lazy" className="object-cover" />
      </div>

      <section className="mx-auto w-full max-w-2xl space-y-3 px-5 py-7 sm:px-8">
        <ActionCard href={BUSINESS_LOGIN_HREF} icon={UserRound} title={signedUpTitle} action={signedUpAction} tinted />
        <ActionCard href={giftsHref} icon={Gift} title={giftTitle} action={live ? t('website.navigation.006') : giftAction} tinted />
      </section>
    </div>
  );
}
