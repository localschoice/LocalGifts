'use client';

/**
 * "Almost there" - the one extra step of a Google sign-up. Google gave us the name and a verified email; the email
 * sign-up form also collects the language and the Terms / Privacy consent, so a new Google account is asked for
 * those here, once, before it goes on (to the same onboarding every new account gets).
 *
 * Same visual language as the sign-in page: a soft brand-tint backdrop, the logo on top, an elevated card.
 */
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { ArrowRight, BadgeCheck, Check, Globe, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { useLocalization } from '@/providers/LocalizationProvider';
import { lgCustomerApi } from '@/services/customerApi';
import { readGoogleSignInState, clearGoogleSignInState } from '@/lib/auth/googleAuth';
import { checkBusinessAccount } from '@/lib/auth/businessAccountCheck';
import { GOOGLE_TERMS_QUERY_KEY } from '@/components/auth/GoogleTermsGate';

const LANGUAGES = [
  { code: 'en', label: 'English', hint: 'Hello!' },
  { code: 'nl', label: 'Nederlands', hint: 'Hallo!' },
];

function AlmostThere() {
  const router = useRouter();
  const { session } = useCustomerAuth();
  const { t, locale, setLocale } = useLocalization();
  const [lang, setLang] = useState(locale === 'nl' ? 'nl' : 'en');
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const queryClient = useQueryClient();

  // Someone who already accepted (or never needs to) has nothing to do here.
  const { data: status } = useQuery({
    queryKey: GOOGLE_TERMS_QUERY_KEY,
    queryFn: () => lgCustomerApi.googleTermsStatus().then((res) => res.data),
  });
  useEffect(() => {
    if (status && !status.needs_terms) router.replace('/discover');
  }, [status, router]);

  const meta = session?.user?.user_metadata ?? {};
  const name = meta.full_name || meta.name || session?.user?.email?.split('@')[0] || '';
  const email = session?.user?.email ?? '';
  const picture = meta.picture || meta.avatar_url || '';

  async function submit() {
    setBusy(true);
    try {
      await lgCustomerApi.completeGoogleSignUp({ locale: lang, termsAccepted: true });
      queryClient.setQueryData(GOOGLE_TERMS_QUERY_KEY, { is_google: true, needs_terms: false });
      // The signed-in profile's language wins over the local one, so refresh the cached profile too - otherwise the
      // next screens stay in the old language until a page reload.
      queryClient.setQueryData(['me'], (old) => (old ? { ...old, locale: lang } : old));
      setLocale(lang);
      await queryClient.invalidateQueries({ queryKey: ['me'] });
      const { next } = readGoogleSignInState();
      clearGoogleSignInState();

      // A business owner who signs in with Google belongs in the business app; everyone else starts onboarding.
      const account = await checkBusinessAccount();
      if (account.status === 'business') { router.replace('/business'); return; }
      try {
        const { data } = await lgCustomerApi.startOnboarding();
        if (data?.status === 'pending') { router.replace(next ? `/onboarding?next=${encodeURIComponent(next)}` : '/onboarding'); return; }
      } catch { /* onboarding is optional - carry on */ }
      router.replace(next && !next.startsWith('/business') ? next : '/discover');
    } catch {
      toast.error(t('auth.google.complete_error', 'Could not finish your sign-up. Please try again.'));
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-linear-to-b from-accent/50 to-background px-4 py-10">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="w-full max-w-md"
      >
        <Link href="/home" aria-label="LocalGifts, Home" className="mx-auto block w-fit"><Image src="/brand/localgifts-logo.svg" alt="LocalGifts" width={202} height={62} priority className="mx-auto block mix-blend-multiply" /></Link>

        <div className="mt-5 space-y-1.5 text-center">
          <h1 className="text-[26px] font-extrabold leading-tight text-navy">{t('auth.google.almost_title', 'Almost there!')}</h1>
          <p className="text-sm text-muted-foreground">{t('auth.google.almost_sub', 'Two quick things before you start.')}</p>
        </div>

        <div className="mt-6 overflow-hidden rounded-3xl bg-background shadow-lg ring-1 ring-black/5">
          {/* who is signing up (from Google) */}
          <div className="flex items-center gap-3 border-b border-border/60 bg-muted/40 px-5 py-4">
            {picture ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={picture} alt="" referrerPolicy="no-referrer" className="size-11 shrink-0 rounded-full object-cover ring-2 ring-background" />
            ) : (
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-base font-bold text-primary ring-2 ring-background">
                {(name || '?').slice(0, 1).toUpperCase()}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-bold text-navy">{name}</p>
              <p className="truncate text-xs text-muted-foreground">{email}</p>
            </div>
            <span className="flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700">
              <BadgeCheck className="size-3.5" aria-hidden="true" /> Google
            </span>
          </div>

          <div className="space-y-6 p-5">
            {/* language */}
            <section className="space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-bold text-navy">
                <Globe className="size-4 text-primary" aria-hidden="true" />
                {t('auth.google.language', 'Language')}
              </div>
              <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label={t('auth.google.language', 'Language')}>
                {LANGUAGES.map((l) => {
                  const active = lang === l.code;
                  return (
                    <button
                      key={l.code}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-testid={`lang-${l.code}`}
                      onClick={() => setLang(l.code)}
                      className={`relative rounded-2xl border-2 px-4 py-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${active ? 'border-primary bg-primary/5 shadow-sm' : 'border-border bg-background hover:border-primary/40'}`}
                    >
                      <span className="block text-[15px] font-bold text-navy">{l.label}</span>
                      <span className="block text-xs text-muted-foreground">{l.hint}</span>
                      <span className={`absolute right-2.5 top-2.5 flex size-5 items-center justify-center rounded-full transition-all ${active ? 'scale-100 bg-primary text-primary-foreground' : 'scale-75 bg-muted text-transparent'}`}>
                        <Check className="size-3" strokeWidth={3} aria-hidden="true" />
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-muted-foreground">{t('auth.google.lang_hint', 'Used for the app and the emails we send you. You can change it later in Settings.')}</p>
            </section>

            {/* terms */}
            <section className="space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-bold text-navy">
                <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
                {t('auth.google.terms_title', 'Terms & Privacy')}
              </div>
              <label
                className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-4 transition-all ${accepted ? 'border-primary bg-primary/5' : 'border-border bg-background hover:border-primary/40'}`}
              >
                <input type="checkbox" data-testid="terms" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="peer sr-only" />
                <span
                  aria-hidden="true"
                  className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-lg border-2 transition-all peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2 ${accepted ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background'}`}
                >
                  <Check className={`size-4 transition-transform ${accepted ? 'scale-100' : 'scale-0'}`} strokeWidth={3} />
                </span>
                <span className="text-[13px] leading-relaxed text-navy">
                  {t('auth.google.terms_pre', 'I agree to the')}{' '}
                  <Link href="/profile/terms" target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="font-semibold text-primary underline underline-offset-2">{t('auth.google.terms', 'Terms')}</Link>{' '}
                  {t('auth.google.terms_and', 'and')}{' '}
                  <Link href="/profile/privacy-policy" target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="font-semibold text-primary underline underline-offset-2">{t('auth.google.privacy', 'Privacy Policy')}</Link>.
                  <span className="mt-1 block text-xs text-muted-foreground">{t('auth.google.terms_hint', 'We need this to create your account.')}</span>
                </span>
              </label>
            </section>

            <div className="space-y-3">
              <button
                type="button"
                onClick={submit}
                disabled={!accepted || busy}
                data-testid="almost-continue"
                className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary text-base font-bold text-primary-foreground shadow-md transition-all hover:opacity-95 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none"
              >
                {busy ? t('auth.google.saving', 'Saving…') : (<>{t('auth.google.continue_btn', 'Continue')} <ArrowRight className="size-4" aria-hidden="true" /></>)}
              </button>
              <p className="text-center text-[11px] leading-snug text-muted-foreground">
                {t('auth.google.almost_pre', 'This creates a customer account. To run a business,')}{' '}
                <Link href="/sign-up?type=business" className="font-semibold text-primary underline underline-offset-2">{t('auth.google.almost_link', 'register it separately')}</Link>.
              </p>
            </div>
          </div>
        </div>
      </motion.div>
    </main>
  );
}

export default function AlmostTherePage() {
  return (
    <RequireCustomerSession title="your account">
      <AlmostThere />
    </RequireCustomerSession>
  );
}
