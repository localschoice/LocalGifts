'use client';

/**
 * Review #30 - "Suggest a local favourite". Business name + city required; category, reason, website/social and email
 * optional. Stored for the admin team only - it never creates a business or anything LIVE. A repeat tip for the same
 * name + city is kept once on the server (and answers the same).
 *
 * Look: the same premium language as the sign-in card - soft brand-tint header with the logo, icon-led muted-fill fields,
 * rounded-full CTA. The header and the action bar are pinned; only the fields scroll.
 */
import { useEffect, useId, useState } from 'react';
import Image from 'next/image';
import { motion } from 'motion/react';
import { Check, Globe, Heart, Loader2, Mail, MapPin, Store, Tag, X } from 'lucide-react';
import { lgCustomerApi } from '@/services/customerApi';
import { useLocalization } from '@/providers/LocalizationProvider';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const INPUT = 'h-12 w-full rounded-xl border border-transparent bg-neutral-100 pl-11 pr-3.5 text-[15px] text-neutral-900 placeholder:text-neutral-400 transition focus:bg-white focus:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30';

function Field({ id, icon: Icon, label, required, error, children }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 flex items-baseline gap-1.5 text-sm font-semibold text-neutral-900">
        {label}
        {required && <span className="text-primary" aria-hidden="true">*</span>}
      </label>
      <div className="relative">
        <Icon className="pointer-events-none absolute left-3.5 top-3.5 size-[18px] text-neutral-400" aria-hidden="true" />
        {children}
      </div>
      {error && <p role="alert" className="mt-1.5 text-xs font-medium text-destructive">{error}</p>}
    </div>
  );
}

export function LocalTipDialog({ open, onClose }) {
  const { t, locale } = useLocalization();
  const uid = useId();
  const [v, setV] = useState({ name: '', city: '', category: '', reason: '', website: '', email: '' });
  const [trap, setTrap] = useState('');
  const [errors, setErrors] = useState({});
  const [state, setState] = useState('idle'); // idle | sending | done

  // Escape closes; the page behind does not scroll while the sheet is open.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);

  if (!open) return null;
  const set = (k) => (e) => setV((p) => ({ ...p, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    const next = {};
    if (!v.name.trim()) next.name = t('cs.tip.err_name', 'Please enter the business name.');
    if (!v.city.trim()) next.city = t('cs.tip.err_city', 'Please enter the city.');
    if (v.email.trim() && !EMAIL_RE.test(v.email.trim())) next.email = t('cs.form.err_email_invalid', 'That email address does not look right.');
    setErrors(next);
    if (Object.keys(next).length) return;
    setState('sending');
    try {
      await lgCustomerApi.localTip({ business_name: v.name, city: v.city, category: v.category, reason: v.reason, website_or_social: v.website, email: v.email, locale, website: trap });
      setState('done');
    } catch {
      setErrors({ form: t('cs.form.err_generic', 'Something went wrong. Please try again.') });
      setState('idle');
    }
  }

  return (
    <div className="fixed inset-0 z-60 flex items-end justify-center bg-neutral-950/60 backdrop-blur-sm sm:items-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${uid}-title`}
        data-testid="tip-dialog"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: 'easeOut' }}
        className="flex max-h-[94dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-white text-neutral-900 shadow-2xl ring-1 ring-black/5 sm:max-h-[90dvh] sm:rounded-3xl"
      >
        {/* pinned header */}
        <div className="relative shrink-0 bg-gradient-to-b from-accent/70 to-white px-6 pb-4 pt-6">
          <button type="button" onClick={onClose} aria-label={t('cs.tip.close', 'Close')} className="absolute right-3 top-3 flex size-9 items-center justify-center rounded-full text-neutral-500 transition hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            <X className="size-5" aria-hidden="true" />
          </button>
          <Image src="/brand/localgifts-logo.svg" alt="LocalGifts" width={120} height={37} className="h-9 w-auto mix-blend-multiply" />
          <h2 id={`${uid}-title`} className="mt-3 text-[22px] font-extrabold leading-tight text-navy">{t('website.coming_soon.025')}</h2>
          {state !== 'done' && <p className="mt-1 text-sm leading-snug text-neutral-600">{t('cs.tip.sub', 'Know a place that deserves to be discovered? Tell us about it.')}</p>}
        </div>

        {state === 'done' ? (
          <div className="flex-1 overflow-y-auto px-6 pb-8 pt-6 text-center" role="status" data-testid="tip-success">
            <motion.span initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 18 }} className="mx-auto flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md">
              <Check className="size-7" strokeWidth={3} aria-hidden="true" />
            </motion.span>
            <p className="mt-5 text-xl font-bold text-navy">{t('cs.tip.success_title', 'Thank you!')}</p>
            <p className="mx-auto mt-1.5 max-w-xs text-sm text-neutral-600">{t('cs.tip.success', "We've received your recommendation. We'll take a look.")}</p>
            <button type="button" onClick={onClose} className="mt-7 h-12 rounded-full bg-primary px-8 text-[15px] font-bold text-primary-foreground shadow-md transition hover:opacity-95">{t('cs.tip.close', 'Close')}</button>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
            {/* only the fields scroll */}
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-5 pt-2">
              <Field id={`${uid}-n`} icon={Store} label={t('cs.tip.name', 'Business name')} required error={errors.name}>
                <input id={`${uid}-n`} className={INPUT} placeholder={t('cs.tip.name_ph', 'e.g. Bakery De Hoek')} value={v.name} onChange={set('name')} maxLength={200} aria-invalid={!!errors.name} autoComplete="off" />
              </Field>
              <Field id={`${uid}-c`} icon={MapPin} label={t('cs.tip.city', 'City')} required error={errors.city}>
                <input id={`${uid}-c`} className={INPUT} placeholder={t('cs.tip.city_ph', 'e.g. Haarlem')} value={v.city} onChange={set('city')} maxLength={120} aria-invalid={!!errors.city} autoComplete="address-level2" />
              </Field>
              <Field id={`${uid}-k`} icon={Tag} label={t('cs.tip.category', 'Category (optional)')}>
                <input id={`${uid}-k`} className={INPUT} placeholder={t('cs.tip.category_ph', 'e.g. Restaurant, shop, spa…')} value={v.category} onChange={set('category')} maxLength={80} autoComplete="off" />
              </Field>
              <Field id={`${uid}-r`} icon={Heart} label={t('cs.tip.reason', 'Why is it special? (optional)')}>
                <textarea id={`${uid}-r`} rows={3} maxLength={1000} className={`${INPUT} h-auto resize-none py-3`} placeholder={t('cs.tip.reason_ph', 'Tell us what makes it special…')} value={v.reason} onChange={set('reason')} />
              </Field>
              <Field id={`${uid}-w`} icon={Globe} label={t('cs.tip.website', 'Website or social media (optional)')}>
                <input id={`${uid}-w`} className={INPUT} placeholder={t('cs.tip.website_ph', 'www.example.nl or @instagram')} value={v.website} onChange={set('website')} maxLength={300} autoComplete="off" />
              </Field>
              <Field id={`${uid}-e`} icon={Mail} label={t('cs.tip.email', 'Your email (optional)')} error={errors.email}>
                <input id={`${uid}-e`} type="email" className={INPUT} placeholder={t('cs.tip.email_ph', 'you@example.com')} value={v.email} onChange={set('email')} maxLength={254} aria-invalid={!!errors.email} autoComplete="email" />
              </Field>
              <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden"><label>Website <input tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} /></label></div>
              {errors.form && <p role="alert" className="text-sm font-medium text-destructive">{errors.form}</p>}
            </div>

            {/* pinned action bar */}
            <div className="shrink-0 border-t border-neutral-100 bg-white px-6 pb-[max(16px,env(safe-area-inset-bottom))] pt-4 shadow-[0_-10px_20px_-14px_rgba(0,0,0,0.18)]">
              <button type="submit" disabled={state === 'sending'} className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary text-[15px] font-bold text-primary-foreground shadow-md transition hover:opacity-95 active:scale-[0.99] disabled:opacity-70">
                {state === 'sending' ? (<><Loader2 className="size-4 animate-spin" aria-hidden="true" /> {t('cs.form.sending', 'One moment…')}</>) : t('cs.tip.submit', 'Send recommendation')}
              </button>
            </div>
          </form>
        )}
      </motion.div>
    </div>
  );
}
