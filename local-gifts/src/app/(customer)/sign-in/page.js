'use client';

/**
 * auth.signin (spec §3, screen 030) — TASK 22's real page, made the ONE
 * unified sign-in for both the customer app and the merchant Business app
 * by TASK 24, per direct user request: "when i click on login the login
 * page should be flexable if i login with vendor creds i should be
 * redirected to business if normal then the normal page there should not
 * be a separate business login page."
 *
 * One email/password form, one real Supabase session (see
 * CustomerAuthProvider.jsx's and src/lib/supabase/client.js's own updated
 * header comments — TASK 24 collapsed the merchant/customer Supabase
 * clients into one shared client specifically so this page's sign-in is
 * immediately visible to `useAuth()` on the /business side too, no
 * explicit session-mirroring code). After a successful sign-in, ONE
 * authenticated call (`checkBusinessAccount()`, shared with AuthGuard.jsx)
 * decides where this account actually belongs:
 *   - a real business account → `/business` (or `next`, if it points
 *     there — AuthGuard.jsx and api.ts's 401 interceptor both send
 *     `?next=` here)
 *   - not a business account (the real, expected 403) → the customer app —
 *     `next` if it's a customer-side path, else /discover
 *   - the business-check itself is unreachable (network/backend hiccup) →
 *     per the task brief's own explicit instruction, a customer whose
 *     REAL sign-in already succeeded must not be stuck on a spinner over a
 *     secondary check timing out — proceed as a customer, log the anomaly.
 * Wrong credentials (Supabase itself rejects) still show the existing
 * customer-facing error message, unchanged from TASK 22.
 */
import { Suspense, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { LOGO_WIDTH } from '@/lib/brandAssets';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter, useSearchParams } from 'next/navigation';
import { KeyRound, Mail, Lock, Eye, EyeOff, CalendarHeart } from 'lucide-react';
import { toast } from 'sonner';
import { customerLoginSchema } from '@/lib/validations/customerAuth';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { checkBusinessAccount } from '@/lib/auth/businessAccountCheck';
import { useDiscoverStore } from '@/stores/discoverStore';
import { Button } from '@/components/ui/button';
import { GoogleButton } from '@/components/auth/GoogleButton';
import { useLocalization } from '@/providers/LocalizationProvider';
import { vmsg } from '@/lib/validations/messages';
import { CustomerLanguageToggle } from '@/components/shared/CustomerLanguageToggle';
import { Input } from '@/components/ui/input';

// `next` is an attacker-controllable query param (anyone can craft
// /sign-in?next=https://evil.example) — without this check, a real login
// here could be used to redirect a genuine sign-in to an external site
// (open-redirect/phishing risk), since router.replace() doesn't restrict
// its target to same-origin on its own. Only a real, same-origin, relative
// path is ever honored; anything else (an absolute URL, a protocol-relative
// `//host` URL) falls through to this page's own safe defaults below.
function safeNext(next) {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : null;
}

export default function CustomerSignInPage() {
  return (
    <Suspense fallback={null}>
      <CustomerSignInPageInner />
    </Suspense>
  );
}

function CustomerSignInPageInner() {
  const { signIn, resendVerification } = useCustomerAuth();
  const { t } = useLocalization();
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeNext(searchParams.get('next'));
  const isSaveGift = !!next && next.startsWith('/gifts/reveal/');
  // W06: only a guest who tapped the header's Gift Calendar icon gets the hint.
  const fromCalendar = next === '/calendar' && searchParams.get('from') === 'calendar';
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  // Direct user bug fix (2026-09-15) — set alongside formError only for the
  // "email not confirmed" case, so the resend action below can target the
  // exact email that was just submitted (never trust `Input`'s live DOM
  // value once the form starts resetting/disabling around it).
  const [unconfirmedEmail, setUnconfirmedEmail] = useState(null);
  const [resending, setResending] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(customerLoginSchema) });

  async function onSubmit(values) {
    setFormError(null);
    setUnconfirmedEmail(null);
    setSubmitting(true);

    try {
      await signIn(values.email, values.password);
    } catch (err) {
      setSubmitting(false);
      const isUnconfirmed = err.message?.toLowerCase().includes('email not confirmed');
      // A blocked account says so, instead of the misleading "incorrect password".
      const isDisabled = err.code === 'user_banned' || /banned/i.test(err.message ?? '');
      setFormError(
        isDisabled
          ? 'disabled'
          : isUnconfirmed
            ? 'unconfirmed'
            : 'wrong'
      );
      // Direct user bug fix (2026-09-15): this used to be a dead end — no
      // way to get a fresh link if the original one had already expired
      // (see customer.auth.service.js's own doc comment on the email-delay
      // bug this project already fixed). The resend button below reuses the
      // same `/api/auth/resend-verification` endpoint the standalone
      // "didn't get the email" flow already calls.
      if (isUnconfirmed) setUnconfirmedEmail(values.email);
      return;
    }

    // Real sign-in already succeeded at this point — everything below only
    // decides WHERE to land, it must never turn into a sign-in failure.
    const result = await checkBusinessAccount();
    setSubmitting(false);

    if (result.status === 'business') {
      router.replace(next && next.startsWith('/business') ? next : '/business');
      return;
    }

    // Direct user bug fix (2026-09-11): whatever Discover filters were
    // active from PRE-login guest browsing (a stray typed search, an old
    // radius) used to silently carry over into the newly-authenticated
    // session — a login is a real clean-slate boundary, not a continuation
    // of anonymous browsing, so Discover starts fresh every time someone
    // actually signs in (same `reset()` Filters' own "Reset" button and a
    // fresh Discover visit's own defaults use — nothing new invented here).
    useDiscoverStore.getState().reset();

    // 'not-business' (the real, expected case for a plain customer) and
    // 'unknown' (the check itself failed — see checkBusinessAccount.js and
    // this page's own header comment) both proceed into the customer app;
    // 'unknown' additionally logs, already done inside checkBusinessAccount().
    router.replace(next && !next.startsWith('/business') ? next : '/discover');
  }

  async function handleResendVerification() {
    if (!unconfirmedEmail || resending) return;
    setResending(true);
    try {
      await resendVerification(unconfirmedEmail);
      toast.success(t('auth.signin.resend_ok', "If that email is registered and not yet verified, we've sent a new verification link, check your inbox."));
    } catch {
      toast.error(t('auth.signin.resend_fail', 'Could not send a new link right now. Please try again in a moment.'));
    } finally {
      setResending(false);
    }
  }

  return (
    // Direct user bug fix ("worst UI, gives no feeling") — this page used
    // to be a flat white background with a bare stacked logo/label and
    // plain-bordered inputs, no visual identity at all. Redesigned with
    // the same language this session's other redesigns already
    // established: a soft brand-tint backdrop, a real welcoming headline,
    // a floating elevated card for the form, icon-led inputs, and
    // rounded-full CTAs — not a new pattern, the SAME one Discover/Give/
    // Profile already use.
    // Pre-launch QA fix (point 47, accessibility) — was a plain <div>; axe
    // flagged `landmark-one-main` (no <main> anywhere) and `region` (no
    // page content contained by a landmark) — this page has no shared
    // shell layout of its own, so the fix lives here directly.
    <main className="relative flex min-h-dvh items-center justify-center bg-gradient-to-b from-accent/50 to-background px-4 py-10">
      <CustomerLanguageToggle className="absolute right-4 top-4 z-20" />
      <div className={`w-full max-w-sm ${isSaveGift ? 'lg:grid lg:max-w-5xl lg:grid-cols-2 lg:items-start lg:gap-x-20' : ''}`}>
        <div className={`mb-6 text-center ${isSaveGift ? 'lg:col-start-1 lg:row-span-6 lg:mb-0 lg:self-center' : ''}`}>
          <Link href="/home" aria-label="LocalGifts, Home" className="mx-auto block w-fit">
            {/* 27 Nov 2026 brief: the horizontal consumer logo, 168 px of visible artwork, centred above the heading */}
            <BrandLogo width={`${LOGO_WIDTH.signIn}px`} testId="signin-logo" />
          </Link>
          {/* Mock page 32 ("Bewaar jouw cadeau"): when the visitor comes from a received Gift's "Save in My Gifts", the heading says so and
              the Gift picture is shown; the form below is the normal sign-in (same behaviour, `next` brings them back to the Gift). */}
          <h1 className={isSaveGift ? 'mt-4 text-[32px] font-extrabold leading-[1.1] tracking-tight text-navy' : 'mt-4 text-2xl font-bold text-navy'} data-testid={isSaveGift ? 'signin-save-gift' : undefined}>
            {isSaveGift ? t('auth.signin.save_gift_title', 'Save your Gift.') : t('auth.signin.title', 'Welcome back')}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {isSaveGift ? t('auth.signin.save_gift_subtitle', 'Sign in to find this Gift again in My Gifts.') : t('auth.signin.subtitle', 'Sign in to continue to LocalGifts')}
          </p>
          {isSaveGift && (
            <div className="relative mx-auto mt-5 aspect-[16/9] w-full overflow-hidden rounded-3xl bg-muted lg:mt-8 lg:aspect-[5/4]">
              <Image src="/revel/revel-closed.png" alt="" fill sizes="384px" className="object-contain p-2" unoptimized />
            </div>
          )}
        </div>

        {fromCalendar && (
          <p data-testid="signin-calendar-hint" className="mb-4 flex items-center justify-center gap-2 rounded-2xl bg-accent px-3.5 py-2.5 text-center text-sm font-medium text-navy">
            <CalendarHeart className="size-4 shrink-0 text-primary" aria-hidden="true" />
            {t('calendar.login_hint', 'Log in to use your Gift Calendar.')}
          </p>
        )}

        <div className={`rounded-3xl bg-background p-6 shadow-lg ring-1 ring-black/5${isSaveGift ? ' lg:col-start-2' : ''}`}>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="email" className="text-sm font-semibold">{t('auth.field.email', 'Email')}</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input id="email" type="email" placeholder="you@example.com" autoComplete="email" aria-invalid={!!errors.email} aria-describedby={errors.email ? 'email-error' : undefined} className="h-11 rounded-xl border-transparent bg-muted pl-10 focus-visible:bg-background" {...register('email')} />
              </div>
              {errors.email && <p id="email-error" role="alert" className="text-xs text-destructive">{vmsg(t, errors.email)}</p>}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="password" className="text-sm font-semibold">{t('auth.field.password', 'Password')}</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder={t('auth.signin.password_ph', 'Enter your password')}
                  autoComplete="current-password"
                  className="h-11 rounded-xl border-transparent bg-muted pl-10 pr-10 focus-visible:bg-background"
                  aria-invalid={!!errors.password}
                  aria-describedby={errors.password ? 'password-error' : undefined}
                  {...register('password')}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? t('auth.password.hide', 'Hide password') : t('auth.password.show', 'Show password')}
                  aria-pressed={showPassword}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-md"
                >
                  {showPassword ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
                </button>
              </div>
              {errors.password && <p id="password-error" role="alert" className="text-xs text-destructive">{vmsg(t, errors.password)}</p>}
            </div>

            {formError && (
              <div role="alert" className="rounded-2xl bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">
                <p>{formError === 'disabled' ? t('auth.signin.err_disabled', 'This account has been disabled, so you cannot sign in or reset its password. If you think this is a mistake, contact support@localgifts.nl.') : formError === 'unconfirmed' ? t('auth.signin.err_unconfirmed', 'Please verify your email before signing in, check your inbox for the link.') : t('auth.signin.err_wrong', 'Incorrect email or password.')}</p>
                {unconfirmedEmail && (
                  <button
                    type="button"
                    onClick={handleResendVerification}
                    disabled={resending}
                    className="mt-1.5 font-semibold underline underline-offset-2 disabled:opacity-60"
                  >
                    {resending ? t('auth.signin.resending', 'Sending…') : t('auth.signin.resend', 'Resend verification email')}
                  </button>
                )}
              </div>
            )}

            <Button type="submit" disabled={submitting} size="lg" className="w-full rounded-full">
              {submitting ? t('auth.signin.submitting', 'Signing in…') : t('auth.signin.submit', 'Sign in')}
            </Button>
          </form>

          {/* Google: a new Google account is created automatically and asked for language + Terms once. */}
          <div className="my-4 flex items-center gap-3 text-xs font-medium text-muted-foreground">
            <span className="h-px flex-1 bg-border" /> {t('auth.or', 'or')} <span className="h-px flex-1 bg-border" />
          </div>
          <GoogleButton next={next} />
        </div>

        <div className={`mt-5 flex items-center justify-between px-1 text-sm${isSaveGift ? ' lg:col-start-2' : ''}`}>
          <Link href="/forgot-password" className="text-muted-foreground underline underline-offset-2">{t('auth.signin.forgot', 'Forgot password?')}</Link>
          <Link href={fromCalendar ? '/sign-up?next=/calendar&from=calendar' : '/sign-up'} className="font-semibold text-primary">{t('auth.signin.create', 'Create account')}</Link>
        </div>

        <div className={`my-5 flex items-center gap-3 text-xs font-medium text-muted-foreground${isSaveGift ? ' lg:col-start-2' : ''}`}>
          <span className="h-px flex-1 bg-border" /> {t('auth.or', 'or')} <span className="h-px flex-1 bg-border" />
        </div>

        {/* Real merchant-side entry point, preserved from the old
            /business/sign-in page (TASK 10) so a counter-staff PIN flow
            stays reachable from the one unified sign-in — see
            RedeemEntryGate.jsx's own "Sign in normally" link, the other
            documented way into this page from that direction. */}
        <Link
          href="/business/redeem"
          className={`flex items-center justify-center gap-1.5 rounded-full bg-muted py-3 text-sm font-semibold text-foreground transition-colors hover:bg-muted/70${isSaveGift ? ' lg:col-start-2' : ''}`}
        >
          <KeyRound className="size-4" aria-hidden="true" />
          {t('auth.signin.pin', 'Redeem with a PIN instead')}
        </Link>

        {/* Direct user request (2026-09-11): a logged-OUT visitor lands on
            the real Home page now, matching the same change in the root
            "/" redirect and the Profile sign-out handler — not Discover. */}
        <Link href="/home" className={`mt-4 block text-center text-xs text-muted-foreground underline underline-offset-2${isSaveGift ? ' lg:col-start-2' : ''}`}>
          {t('auth.signin.guest', 'Continue as guest')}
        </Link>
      </div>
    </main>
  );
}
