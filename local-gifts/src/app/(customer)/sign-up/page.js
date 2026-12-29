'use client';

/**
 * auth.create (spec §3, screen 031) — TASK 35 (Phase 8, Merchant
 * Self-Registration) rework, per the project owner's own correction
 * (2026-09-07) overriding an earlier draft brief: business
 * self-registration is NOT a separate `/business/register` route — it's
 * this SAME `/sign-up` page, extended with an account-type choice first,
 * matching TASK 24's own "one sign-in flow, routed by role" precedent
 * extended to sign-up.
 *
 * Three states, one coherent flow (a "Back" action between steps, not a
 * hard navigation to a different route):
 *   'choice'   — two cards: "Create a customer account" / "Register your
 *                business". No form visible until one is picked.
 *   'customer' — the EXACT pre-existing customer form (name/email/
 *                password/confirm), unchanged in substance — see
 *                CustomerSignUpForm below.
 *   'business' — W05 S01/S02, see components/business/BusinessRegistrationFlow.jsx.
 *
 * Both real forms show the same "check your email" confirmation on
 * success (a business account also needs email verification before it
 * can sign in — `business.auth.service.js:registerBusiness`'s own doc
 * comment explains why this does NOT use an invite-style auto-confirmed
 * account) — one shared confirmation view, not two near-duplicates; the
 * confirmation view's own logo still switches on which flow was just
 * completed (`registered.type`), same as the header above the form does.
 *
 * ⚠️ Direct UI feedback (2026-09-07), addressed here:
 *   1. Tighter field spacing — was space-y-6/space-y-4/space-y-1.5
 *      throughout; the business form's own length (7+ fields) made the
 *      old spacing feel excessive. Tightened consistently across both
 *      forms (space-y-3/space-y-1).
 *   2. Sticky header + footer — the page is now a real column layout
 *      (header / scrollable middle / footer) instead of one centered
 *      block, so the logo stays visible while scrolling a long form and
 *      the primary action (submit button, or the "Sign in" link on the
 *      choice step) stays reachable at the bottom without hunting for
 *      it. The submit button lives in the sticky footer, wired to the
 *      form in <main> via the HTML5 `form="<id>"` attribute; the button's
 *      own busy/disabled state is lifted up to this page component
 *      (`submitting`) rather than kept local to each form, since the
 *      footer button now renders outside the <form> element itself.
 *   3. Real logo — `/brand/localgifts-logo.svg` (was `/logo-v2.png`), shared by both the customer and business
 *      flows (previously two separate assets, `/logo.png` and
 *      `/logo-business.png`, swapped based on the current step).
 */
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { User, Briefcase, ArrowLeft, ChevronRight, Mail, Lock, Eye, EyeOff, Check, Globe } from 'lucide-react';
import { toast } from 'sonner';
import { GoogleButton } from '@/components/auth/GoogleButton';
import { customerSignupSchema } from '@/lib/validations/customerAuth';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { BusinessRegistrationFlow } from '@/components/business/BusinessRegistrationFlow';
import { CustomerLanguageToggle } from '@/components/shared/CustomerLanguageToggle';
import { useLocalization } from '@/providers/LocalizationProvider';
import { vmsg } from '@/lib/validations/messages';

export default function SignUpPage() {
  return (
    <Suspense fallback={null}>
      <SignUpPageInner />
    </Suspense>
  );
}

// Direct user request (2026-09-17) — the Home page's "For businesses" CTA
// should land straight on the business form, not the choice step first.
// Reads `?type=business` (set by that CTA's link) to skip 'choice' on
// first render — still the same in-page step flow otherwise, just a
// different initial step. `?type=customer` does the same for the customer
// form (client review 28-10 #3: Coming Soon's final CTA -> customer onboarding).
function SignUpPageInner() {
  const { t } = useLocalization();
  const searchParams = useSearchParams();
  const typeParam = searchParams.get('type');
  // W06: keep the Gift Calendar return when a guest detours through sign-up.
  const signInHref = searchParams.get('from') === 'calendar' ? '/sign-in?next=/calendar&from=calendar' : '/sign-in';
  const initialStep = typeParam === 'business' || typeParam === 'customer' ? typeParam : 'choice';
  const [step, setStep] = useState(initialStep); // 'choice' | 'customer' | 'business'
  const [registered, setRegistered] = useState(null); // { email, type } | null
  const [submitting, setSubmitting] = useState(false);

  function chooseStep(next) {
    setSubmitting(false);
    setStep(next);
  }

  // W05 S01/S02: registration and email verification are part of onboarding stage 1, with the six-stage tracker.
  if (step === 'business') {
    return <BusinessRegistrationFlow signInHref={signInHref} onBack={typeParam === 'business' ? undefined : () => chooseStep('choice')} />;
  }

  if (registered) {
    return (
      // Pre-launch QA fix (point 47) — same missing-<main> gap as sign-in's
      // own root, this is a genuinely separate page state (post-
      // registration), not covered by the <main> further down in this file.
      <main className="relative flex min-h-dvh items-center justify-center bg-gradient-to-b from-accent/50 to-background px-4 text-center">
        <CustomerLanguageToggle className="absolute right-4 top-4 z-20" />
        <div className="w-full max-w-sm rounded-3xl bg-background p-8 shadow-lg ring-1 ring-black/5">
          <Link href="/home" aria-label="LocalGifts, Home" className="mx-auto block w-fit">
            <Image src="/brand/localgifts-logo.svg" alt="LocalGifts" width={216} height={66} priority className="block mix-blend-multiply" />
          </Link>
          <div className="mx-auto mt-5 flex size-14 items-center justify-center rounded-full bg-accent">
            <Mail className="size-7 text-primary" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-base font-bold">{t('auth.signup.inbox_title', 'Check your inbox')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t('auth.signup.inbox_pre', "We've sent a verification link to")} <strong className="text-foreground">{registered.email}</strong>. {t('auth.signup.inbox_mid', 'Confirm it, then')}{' '}
            <Link href={signInHref} className="font-semibold text-primary">{t('auth.signup.inbox_link', 'sign in')}</Link>.
          </p>
        </div>
      </main>
    );
  }

  return (
    // Direct user bug fix ("too basic, no feeling") — same soft brand-tint
    // backdrop + elevated-card treatment sign-in's own redesign already
    // uses, instead of a flat white page with hairline borders for
    // header/footer.
    <div className="flex min-h-dvh flex-col bg-gradient-to-b from-accent/50 to-background">
      <header className="sticky top-0 z-10 shrink-0 space-y-2 bg-background/80 px-4 py-4 text-center backdrop-blur-sm">
        <CustomerLanguageToggle className="absolute right-4 top-4 z-20" />
        <Link href="/home" aria-label="LocalGifts, Home" className="mx-auto block w-fit">
          <Image src="/brand/localgifts-logo.svg" alt="LocalGifts" width={216} height={66} priority className="block mix-blend-multiply" />
        </Link>
        {/* Pre-launch QA fix (point 47, accessibility) — this was a plain
            <p>, so the page had no level-one heading at all (axe:
            `page-has-heading-one`). Same visual size/weight as before
            (the class list is unchanged), just the correct semantic tag. */}
        <h1 className="text-sm text-muted-foreground">
          {step === 'choice' ? t('auth.signup.head_choice', 'Create your account') : t('auth.signup.head_customer', 'Create your customer account')}
        </h1>
      </header>

      <main className="flex-1 overflow-y-auto px-4 py-5">
        <div className="mx-auto w-full max-w-sm">
          {step === 'choice' ? (
            <AccountTypeChoice onChoose={chooseStep} />
          ) : (
            <div className="rounded-3xl bg-background p-6 shadow-lg ring-1 ring-black/5">
              {step === 'customer' && (
                <CustomerSignUpForm
                  onBack={() => chooseStep('choice')}
                  onBusiness={() => chooseStep('business')}
                  onSuccess={(email) => setRegistered({ email, type: 'customer' })}
                  setSubmitting={setSubmitting}
                />
              )}
            </div>
          )}
        </div>
      </main>

      <footer className="sticky bottom-0 z-10 shrink-0 bg-background/80 px-4 py-4 shadow-[0_-8px_16px_-12px_rgba(0,0,0,0.12)] backdrop-blur-sm">
        <div className="mx-auto w-full max-w-sm">
          {step === 'choice' && (
            <p className="text-center text-sm text-muted-foreground">
              {t('auth.signup.have_account', 'Already have an account?')} <Link href={signInHref} className="font-semibold text-primary">{t('auth.signup.sign_in', 'Sign in')}</Link>
            </p>
          )}
          {step === 'customer' && (
            <Button type="submit" form="customer-signup-form" disabled={submitting} size="lg" className="w-full rounded-full">
              {submitting ? t('auth.signup.creating_btn', 'Creating account…') : t('auth.signup.create_btn', 'Create account')}
            </Button>
          )}
        </div>
      </footer>
    </div>
  );
}

// Direct user request (2026-09-18) — the prior version (a flat icon +
// one line of copy per row) still read as "too basic" once actually
// seen live, despite already being an improvement over the original
// plain bordered rows. Rebuilt as real benefit cards — a solid-tinted
// header band per option (accent for customer, navy for business, so
// the two are visually distinct, not just two identical grey rows) plus
// 3 concrete benefit bullets each — chosen directly by the project owner
// over two other sketched directions (a segmented toggle, an illustrated
// hero+trust-strip) via an explicit design-direction choice.
function AccountTypeChoice({ onChoose }) {
  const { t } = useLocalization();
  return (
    <div className="space-y-4">
      <AccountTypeCard
        onClick={() => onChoose('customer')}
        icon={User}
        title={t('auth.signup.card_customer_title', 'Create a customer account')}
        subtitle={t('auth.signup.card_customer_sub', 'Discover, buy and send local Gifts')}
        tone="accent"
        benefits={[t('auth.signup.card_customer_b1', 'Discover local Gifts near you'), t('auth.signup.card_customer_b2', 'Send Gifts to anyone, in seconds'), t('auth.signup.card_customer_b3', 'Save your favourites for later')]}
      />
      <AccountTypeCard
        onClick={() => onChoose('business')}
        icon={Briefcase}
        title={t('auth.signup.card_business_title', 'Register your business')}
        subtitle={t('auth.signup.card_business_sub', 'Sell Gifts through LocalGifts')}
        tone="navy"
        benefits={[t('auth.signup.card_business_b1', 'Reach new local customers'), t('auth.signup.card_business_campaigns', 'Join local campaigns'), t('auth.signup.card_business_b3', 'Get live in minutes')]}
      />
    </div>
  );
}

function AccountTypeCard({ onClick, icon: Icon, title, subtitle, tone, benefits }) {
  const { t } = useLocalization();
  const isNavy = tone === 'navy';
  return (
    <button
      type="button"
      onClick={onClick}
      className="group block w-full overflow-hidden rounded-3xl bg-background text-left shadow-sm ring-1 ring-black/5 transition-all hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <div className={`flex items-center gap-3 px-5 py-4 ${isNavy ? 'bg-navy text-white' : 'bg-accent text-navy'}`}>
        <span className={`flex size-10 shrink-0 items-center justify-center rounded-full ${isNavy ? 'bg-white/15' : 'bg-white/70'}`}>
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-base font-bold">{title}</p>
          <p className={`text-xs ${isNavy ? 'text-white/70' : 'text-navy/70'}`}>{subtitle}</p>
        </div>
      </div>

      <div className="space-y-2 px-5 py-4">
        {benefits.map((benefit) => (
          <div key={benefit} className="flex items-center gap-2 text-sm text-muted-foreground">
            <Check className={`size-4 shrink-0 ${isNavy ? 'text-navy' : 'text-primary'}`} aria-hidden="true" />
            {benefit}
          </div>
        ))}
        <div className="flex items-center justify-end gap-1 pt-1 text-sm font-semibold text-primary">
          {t('auth.signup.get_started', 'Get started')}
          <ChevronRight className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </div>
      </div>
    </button>
  );
}

// Pre-launch QA fix (point 49) — a real, required Terms/Privacy consent
// checkbox, shared by both forms below. Links to the real, publicly
// reachable content pages (src/app/(customer)/profile/terms,
// /profile/privacy-policy — confirmed reachable signed-out) rather than
// dead/placeholder links, opened in a new tab so an in-progress signup
// form isn't lost by navigating away from it.
function TermsCheckbox({ id, register, error }) {
  const { t } = useLocalization();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="flex items-start gap-2 text-xs text-muted-foreground">
        <input
          id={id}
          type="checkbox"
          className="mt-0.5 size-4 shrink-0 rounded border-border text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          {...register('termsAccepted')}
        />
        <span>
          {t('auth.signup.terms_pre', 'I agree to the')}{' '}
          <Link href="/profile/terms" target="_blank" rel="noreferrer" className="font-semibold text-primary underline underline-offset-2">{t('auth.signup.terms', 'Terms')}</Link>
          {' '}{t('auth.signup.terms_and', 'and')}{' '}
          <Link href="/profile/privacy-policy" target="_blank" rel="noreferrer" className="font-semibold text-primary underline underline-offset-2">{t('auth.signup.privacy', 'Privacy Policy')}</Link>.
        </span>
      </label>
      {error && <p className="text-xs text-destructive">{vmsg(t, error)}</p>}
    </div>
  );
}

// Client doc "LG - Review" point 4 ("Main language must control the
// complete account experience") — neither sign-up form ever asked for a
// language at all, even though the backend already accepted/stored it
// (customer.auth.controller.js) or now does (business.auth.controller.js).
// Every account, customer or business, picks this here; it becomes the
// one real account-level primary language driving the interface, the
// dashboard, and every automated email from this point on (changeable
// later in Settings).
function LanguageField({ control, name = 'locale', defaultValue = 'en' }) {
  const { t } = useLocalization();
  return (
    <div className="space-y-1">
      <label className="text-sm font-semibold">{t('auth.field.language', 'Language')}</label>
      <Controller
        name={name}
        control={control}
        defaultValue={defaultValue}
        render={({ field }) => (
          <div className="relative">
            <Globe className="pointer-events-none absolute left-3.5 top-1/2 z-10 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger className="h-11 rounded-xl border-transparent bg-muted pl-10 focus-visible:bg-background">
                <SelectValue>{field.value === 'nl' ? 'Nederlands' : 'English'}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="en">English</SelectItem>
                <SelectItem value="nl">Nederlands</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
      />
      <p className="text-xs text-muted-foreground">{t('auth.signup.lang_hint', 'This sets your account language for the app and all emails — you can change it later in Settings.')}</p>
    </div>
  );
}

function BackButton({ onClick }) {
  const { t } = useLocalization();
  return (
    <button type="button" onClick={onClick} className="flex items-center gap-1 rounded-full py-1 pr-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
      <ArrowLeft className="size-3.5" aria-hidden="true" /> {t('auth.signup.back', 'Back')}
    </button>
  );
}

// Shared icon-led field wrapper — same visual language sign-in's own
// redesign established (Mail/Lock icon inside a muted-fill rounded-xl
// input) — used across both forms below instead of the plain bordered
// `Input` these forms rendered bare before.
function IconField({ icon: Icon, id, label, error, optional, children, ...inputProps }) {
  const { t } = useLocalization();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-sm font-semibold">
        {label} {optional && <span className="font-normal text-muted-foreground">{t('auth.field.optional', '(optional)')}</span>}
      </label>
      <div className="relative">
        {Icon && <Icon className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />}
        {children ?? <Input id={id} className={Icon ? 'h-11 rounded-xl border-transparent bg-muted pl-10 focus-visible:bg-background' : 'h-11 rounded-xl border-transparent bg-muted focus-visible:bg-background'} {...inputProps} />}
      </div>
      {error && <p className="text-xs text-destructive">{vmsg(t, error)}</p>}
    </div>
  );
}

// The pre-existing customer form (name/email/password/confirm) — same
// fields/validation as before; its submit button now lives in the page's
// sticky footer (targets this form via `id="customer-signup-form"` +
// the footer button's `form` attribute), so `submitting` is lifted to
// the parent page component instead of kept local.
function CustomerSignUpForm({ onBack, onBusiness, onSuccess, setSubmitting }) {
  const { register: registerCustomer } = useCustomerAuth();
  const { t, locale } = useLocalization();
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm({ resolver: zodResolver(customerSignupSchema), defaultValues: { locale } });

  // The account-language field follows the page's NL | EN switch (the person can still pick differently afterwards).
  useEffect(() => { setValue('locale', locale); }, [locale, setValue]);

  async function onSubmit(values) {
    setSubmitting(true);
    try {
      await registerCustomer({ name: values.name, email: values.email, password: values.password, locale: values.locale, termsAccepted: values.termsAccepted });
      onSuccess(values.email);
    } catch (err) {
      // Direct user request (2026-09-07) — submission-level errors (as
      // opposed to per-field validation, which stays inline under each
      // input) now surface via the shared Sonner toaster mounted in the
      // root layout, not a plain in-page paragraph.
      toast.error(err.status === 409 ? t('auth.signup.err_taken', 'That email is already registered, try signing in instead.') : t('auth.signup.err_customer', 'Could not create your account. Please try again.'));
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-3">
      <BackButton onClick={onBack} />
      {/* Google skips this form; a new Google account is asked for language + Terms on the next screen. */}
      <GoogleButton label={t('auth.signup.google_label', 'Sign up with Google')} onBusinessClick={onBusiness} />
      <div className="flex items-center gap-3 text-xs font-medium text-muted-foreground">
        <span className="h-px flex-1 bg-border" /> {t('auth.signup.or_email', 'or sign up with email')} <span className="h-px flex-1 bg-border" />
      </div>
      <form id="customer-signup-form" onSubmit={handleSubmit(onSubmit)} className="space-y-3">
        <IconField icon={User} id="name" label={t('auth.field.name', 'Name')} placeholder={t('auth.signup.name_ph', 'e.g. Alex Doe')} error={errors.name} autoComplete="name" {...register('name')} />
        <IconField icon={Mail} id="email" label={t('auth.field.email', 'Email')} type="email" placeholder="you@example.com" error={errors.email} autoComplete="email" {...register('email')} />

        <IconField icon={Lock} id="password" label={t('auth.field.password', 'Password')} error={errors.password}>
          <Input
            id="password"
            type={showPassword ? 'text' : 'password'}
            placeholder={t('auth.signup.password_ph', 'Create a password')}
            autoComplete="new-password"
            className="h-11 rounded-xl border-transparent bg-muted pl-10 pr-10 focus-visible:bg-background"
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
        </IconField>

        <IconField icon={Lock} id="confirmPassword" label={t('auth.field.confirm_password', 'Confirm password')} placeholder={t('auth.signup.confirm_ph', 'Confirm your password')} type={showPassword ? 'text' : 'password'} error={errors.confirmPassword} autoComplete="new-password" {...register('confirmPassword')} />

        <LanguageField control={control} defaultValue={locale} />

        <TermsCheckbox id="customer-terms" register={register} error={errors.termsAccepted} />
      </form>
    </div>
  );
}
