'use client';

/**
 * W05 S01 + S02: business registration and email verification, both inside main stage 1 (Business). They run before a business
 * session exists, so this lives on the customer `/sign-up` route and uses the customer localization provider.
 *
 * Account fields, validation and `POST /api/business/register` are the existing ones. Category is gone: Admin chooses it per Gift
 * during review. The address stays the existing manual picker until the Google autocomplete work (blocked) replaces it.
 *
 * "Change email address" returns to the still-mounted form, so every value survives. The server has no change-email operation for an
 * account that cannot sign in yet: submitting a corrected address registers it fresh, and the unverified account stays behind
 * (docs/KNOWN_ISSUES.md #38).
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useForm, Controller, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ChevronLeft, CheckCircle2, Eye, EyeOff, Mail } from 'lucide-react';
import { toast } from 'sonner';
import { businessSignupSchema } from '@/lib/validations/customerAuth';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { businessApi } from '@/services/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { AddressMapPicker } from '@/components/shared/AddressMapPicker';
import { CustomerLanguageToggle } from '@/components/shared/CustomerLanguageToggle';
import { OnboardingProgressTracker } from '@/components/business/OnboardingProgressTracker';
import { formatPhoneInput } from '@/lib/phone';
import { useLocalization } from '@/providers/LocalizationProvider';
import { fill } from '@/lib/i18n/w05';
import { track, useTrackOnce, getTrackingPayload } from '@/lib/tracking';

// The endpoint has no server-side limit to report, so this client-side wait is what `verify.resend_cooldown` counts down.
const RESEND_COOLDOWN_SECONDS = 60;

// The zod schema's English messages -> the supplied W05 keys. The password minimum keeps its existing message: it states the real rule.
const VALIDATION_KEYS = {
  'Invalid email address': 'w05.validation.email',
  'Passwords do not match': 'w05.validation.password_match',
  'You must agree to the Terms and Privacy Policy': 'w05.validation.consent',
  'Your name is required': 'w05.validation.required',
  'Business name is required': 'w05.validation.required',
  'Password must be at least 8 characters': 'auth.v.password_min',
};

const INPUT = 'h-11 rounded-xl bg-background';

function Field({ id, label, error, children }) {
  const { t } = useLocalization();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-sm font-semibold text-navy">{label}</label>
      {children}
      {error && <p className="text-xs text-destructive">{t(VALIDATION_KEYS[error.message] ?? '', error.message)}</p>}
    </div>
  );
}

function RegistrationHeader({ signInHref, showSignIn }) {
  const { t } = useLocalization();
  return (
    <header className="sticky top-0 z-40 flex w-full flex-col items-center border-b border-border bg-background/95 px-4 pb-3 pt-4 backdrop-blur-md">
      <CustomerLanguageToggle className="absolute left-4 top-4" />
      {showSignIn && (
        <Link href={signInHref} className="absolute right-4 top-5 text-xs font-semibold text-navy hover:underline">
          {t('w05.common.login', 'Log in')}
        </Link>
      )}
      <Link href="/discover" className="block w-fit">
        <Link href="/business/home" aria-label="LocalGifts Business, Home" className="inline-flex shrink-0" data-testid="business-logo-link"><Image src="/brand/localgifts-business-logo.png" alt="LocalGifts Business" width={140} height={40} priority className="mb-2 mix-blend-multiply" data-logo="business" /></Link>
      </Link>
      <OnboardingProgressTracker current="business" completed={[]} variant="default" className="w-full max-w-lg" translate={t} />
    </header>
  );
}

function ConsentLabel() {
  const { t } = useLocalization();
  const consent = t('w05.register.consent', 'I agree to the terms and conditions and the privacy policy.');
  const terms = t('w05.register.terms_link', 'terms and conditions');
  const privacy = t('w05.register.privacy_link', 'privacy policy');
  const [beforeTerms, afterTerms = ''] = consent.split(terms);
  const [between, afterPrivacy = ''] = afterTerms.split(privacy);
  const link = 'font-semibold text-primary underline underline-offset-2';
  return (
    <span>
      {beforeTerms}
      <Link href="/profile/terms" target="_blank" rel="noreferrer" className={link}>{terms}</Link>
      {between}
      <Link href="/profile/privacy-policy" target="_blank" rel="noreferrer" className={link}>{privacy}</Link>
      {afterPrivacy}
    </span>
  );
}

function PasswordInput({ id, placeholder, shown, onToggle, field }) {
  const { t } = useLocalization();
  return (
    <div className="relative">
      <Input id={id} type={shown ? 'text' : 'password'} placeholder={placeholder} autoComplete="new-password" className={`${INPUT} pr-10`} {...field} />
      <button
        type="button"
        onClick={onToggle}
        aria-label={shown ? t('w05.common.hide_password', 'Hide password') : t('w05.common.show_password', 'Show password')}
        aria-pressed={shown}
        className="absolute right-3.5 top-1/2 -translate-y-1/2 rounded-md text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        {shown ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
      </button>
    </div>
  );
}

function VerificationView({ email, onChangeEmail }) {
  const { t } = useLocalization();
  const { resendVerification } = useCustomerAuth();
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState(null); // { ok: boolean, text: string } | null
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function resend() {
    setSending(true);
    setNotice(null);
    try {
      const res = await resendVerification(email);
      if (res?.status !== 'success') throw new Error('resend_failed');
      setNotice({ ok: true, text: t('w05.verify.resend_success', 'A new verification email has been sent.') });
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch {
      setNotice({ ok: false, text: t('w05.verify.resend_error', 'The email could not be sent. Please try again.') });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-5">
      <button type="button" onClick={onChangeEmail} className="flex items-center gap-1.5 text-base font-bold text-navy">
        <ChevronLeft className="size-5" aria-hidden="true" />
        {t('w05.verify.page_title', 'Email verification')}
      </button>
      <div className="flex flex-col items-center gap-2 text-center">
        <div className="flex size-16 items-center justify-center rounded-full bg-accent">
          <Mail className="size-8 text-navy" aria-hidden="true" />
        </div>
        <h1 className="mt-2 text-2xl font-extrabold text-navy">{t('w05.verify.title', 'Verify your email address')}</h1>
        <p className="text-sm text-muted-foreground">{t('w05.verify.sent_intro', 'We have sent an email to')}</p>
        <p className="break-all text-sm font-bold text-navy">{email}</p>
      </div>
      <div className="rounded-xl border border-border bg-muted/30 p-4 text-center text-sm">
        <p className="font-medium text-navy">{t('w05.verify.instructions', 'Open the email and follow the instructions.')}</p>
        <p className="mt-1 text-muted-foreground">{t('w05.verify.next', 'Then complete your business details.')}</p>
      </div>
      <p className="text-center text-sm text-muted-foreground">
        {t('w05.verify.missing', 'No email yet?')}<br />{t('w05.verify.spam', 'Check your spam folder too.')}
      </p>
      <Button type="button" onClick={resend} disabled={sending || cooldown > 0} className="h-12 w-full rounded-md font-bold">
        {sending ? t('w05.common.sending', 'Sending…') : t('w05.verify.resend', 'Resend verification email')}
      </Button>
      {notice && <p role="status" className={`text-center text-xs ${notice.ok ? 'text-success' : 'text-destructive'}`}>{notice.text}</p>}
      {cooldown > 0 && (
        <p className="text-center text-xs text-muted-foreground">
          {fill(t('w05.verify.resend_cooldown', 'You can request another email in {seconds} seconds.'), { seconds: cooldown })}
        </p>
      )}
      <button type="button" onClick={onChangeEmail} className="mx-auto block text-sm font-semibold text-primary hover:underline">
        {t('w05.verify.change_email', 'Change email address')}
      </button>
      <p className="text-center text-xs text-muted-foreground">{t('w05.verify.saved', 'Your details have been saved.')}</p>
    </div>
  );
}

export function BusinessRegistrationFlow({ signInHref, onBack }) {
  const { t, locale } = useLocalization();
  const [registeredEmail, setRegisteredEmail] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  useTrackOnce('business_signup_started'); // tracking option B

  const { register, control, handleSubmit, setValue, formState: { errors } } = useForm({
    resolver: zodResolver(businessSignupSchema),
    defaultValues: { lat: null, lng: null, googlePlaceId: null, locale },
  });

  // The account language follows the page's NL | EN switch; it can still be set differently below.
  useEffect(() => { setValue('locale', locale); }, [locale, setValue]);

  const addressValue = useWatch({ control, name: 'address' }) ?? '';
  const latValue = useWatch({ control, name: 'lat' });
  const lngValue = useWatch({ control, name: 'lng' });

  async function onSubmit(values) {
    setSubmitting(true);
    try {
      const res = await businessApi.register({
        ownerName: values.ownerName,
        email: values.email,
        password: values.password,
        businessName: values.businessName,
        address: values.address || undefined,
        phone: values.phone || undefined,
        lat: values.lat ?? undefined,
        lng: values.lng ?? undefined,
        googlePlaceId: values.googlePlaceId ?? undefined,
        locale: values.locale,
        termsAccepted: values.termsAccepted,
        tracking: getTrackingPayload() ?? undefined, // tracking option B: consent travels with the sign-up (server-side Meta CompleteRegistration)
      });
      // A new account only (201); a resent verification for an existing one is not a sign-up. Same event id as the server event, so Meta dedupes.
      if (res?.status === 201 && res.data?.partnerId) track('business_signup_completed', { event_id: `business_signup:${res.data.partnerId}` });
      setRegisteredEmail(values.email);
    } catch (err) {
      const fieldError = err.response?.data?.errors && Object.values(err.response.data.errors)[0];
      toast.error(
        err.response?.status === 409
          ? t('auth.signup.err_taken', 'That email is already registered, try signing in instead.')
          : !err.response
            ? t('w05.error.network', 'No connection. Check your internet connection and try again.')
            : fieldError || t('w05.error.registration', 'Registration failed. Check your details and try again.')
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center bg-gradient-to-b from-accent/50 to-background">
      <RegistrationHeader signInHref={signInHref} showSignIn={!registeredEmail} />
      <main className="w-full max-w-lg flex-1 px-4 py-6 sm:py-8">
        <div className="rounded-3xl bg-background p-5 shadow-lg ring-1 ring-black/5 sm:p-6">
          {registeredEmail && <VerificationView email={registeredEmail} onChangeEmail={() => setRegisteredEmail(null)} />}

          {/* Stays mounted while the verification view shows, so Change email address finds every value intact. */}
          <form onSubmit={handleSubmit(onSubmit)} className={registeredEmail ? 'hidden' : 'space-y-3'} noValidate>
            {onBack && (
              <button type="button" onClick={onBack} className="flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground">
                <ChevronLeft className="size-4" aria-hidden="true" /> {t('w05.common.back', 'Back')}
              </button>
            )}
            <div>
              <h1 className="text-2xl font-extrabold leading-tight text-navy">{t('w05.register.title', 'Register your business')}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{t('w05.register.intro', 'Create your account and add your basic business details.')}</p>
            </div>
            <p className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm font-semibold text-emerald-800">
              <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
              {t('w05.register.payment_note', 'You only pay after approval.')}
            </p>

            <h2 className="pt-2 text-lg font-bold text-navy">{t('w05.register.account_title', 'Your account')}</h2>
            <Field id="ownerName" label={t('w05.register.name_label', 'Your name')} error={errors.ownerName}>
              <Input id="ownerName" placeholder={t('w05.register.name_placeholder', 'First and last name')} autoComplete="name" className={INPUT} {...register('ownerName')} />
            </Field>
            <Field id="email" label={t('w05.register.email_label', 'Email address')} error={errors.email}>
              <Input id="email" type="email" placeholder={t('w05.register.email_placeholder', 'name@yourbusiness.com')} autoComplete="email" className={INPUT} {...register('email')} />
            </Field>
            <Field id="password" label={t('w05.register.password_label', 'Password')} error={errors.password}>
              <PasswordInput id="password" placeholder={t('w05.register.password_placeholder', 'Choose a password')} shown={showPassword} onToggle={() => setShowPassword((v) => !v)} field={register('password')} />
            </Field>
            <Field id="confirmPassword" label={t('w05.register.confirm_password_label', 'Confirm password')} error={errors.confirmPassword}>
              <PasswordInput id="confirmPassword" placeholder={t('w05.register.confirm_password_placeholder', 'Re-enter your password')} shown={showConfirm} onToggle={() => setShowConfirm((v) => !v)} field={register('confirmPassword')} />
            </Field>

            <h2 className="pt-2 text-lg font-bold text-navy">{t('w05.register.business_title', 'Your business')}</h2>
            <Field id="businessName" label={t('w05.register.business_name_label', 'Business name')} error={errors.businessName}>
              <Input id="businessName" className={INPUT} {...register('businessName')} />
            </Field>
            <div className="space-y-1">
              <span className="text-sm font-semibold text-navy">{t('w05.register.address_label', 'Address (optional)')}</span>
              <AddressMapPicker
                labels={{
                  searchPlaceholder: t('w05.register.address_placeholder', 'Find your business'),
                  searchAria: t('w05.register.address_placeholder', 'Find your business'),
                  hint: t('auth.map.hint', 'Search above, or tap the map to set your exact location. Drag the marker to fine-tune.'),
                }}
                value={{ address: addressValue, lat: latValue, lng: lngValue }}
                onChange={(next) => {
                  setValue('address', next.address, { shouldValidate: true });
                  setValue('lat', next.lat);
                  setValue('lng', next.lng);
                  // A picked Google business sets the listing; typing a new address clears it; nudging the pin on the map keeps it.
                  if ('googlePlaceId' in next || next.lat == null) setValue('googlePlaceId', next.googlePlaceId ?? null);
                }}
              />
            </div>
            <Field id="phone" label={t('w05.register.phone_label', 'Phone (optional)')}>
              <Input
                id="phone"
                type="tel"
                autoComplete="tel"
                placeholder={t('w05.register.phone_placeholder', 'e.g. +31 6 1234 5678')}
                className={INPUT}
                {...register('phone')}
                onChange={(e) => setValue('phone', formatPhoneInput(e.target.value))}
              />
            </Field>
            <div className="space-y-1">
              <span className="text-sm font-semibold text-navy">{t('w05.register.account_language_label', 'Account language')}</span>
              <Controller
                name="locale"
                control={control}
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger aria-label={t('w05.register.account_language_label', 'Account language')} className="h-11 w-full rounded-xl">
                      <SelectValue>{field.value === 'nl' ? t('w05.common.dutch', 'Dutch') : t('w05.common.english', 'English')}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="nl">{t('w05.common.dutch', 'Dutch')}</SelectItem>
                      <SelectItem value="en">{t('w05.common.english', 'English')}</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
              <p className="text-xs text-muted-foreground">{t('w05.register.account_language_help', 'For your dashboard and emails. You can change this later.')}</p>
            </div>
            <div className="space-y-1 pt-1">
              <label htmlFor="business-terms" className="flex items-start gap-2 text-sm text-muted-foreground">
                <input id="business-terms" type="checkbox" className="mt-0.5 size-4 shrink-0 rounded border-border text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" {...register('termsAccepted')} />
                <ConsentLabel />
              </label>
              {errors.termsAccepted && <p className="text-xs text-destructive">{t('w05.validation.consent', errors.termsAccepted.message)}</p>}
            </div>
            <Button type="submit" disabled={submitting} className="h-12 w-full rounded-md font-bold">
              {submitting ? t('w05.common.sending', 'Sending…') : t('w05.register.submit', 'Register your business')}
            </Button>
            <p className="text-center text-sm text-muted-foreground">
              {t('w05.register.existing_account', 'Already have an account?')}{' '}
              <Link href={signInHref} className="font-semibold text-primary">{t('w05.common.login', 'Log in')}</Link>
            </p>
          </form>
        </div>
      </main>
    </div>
  );
}
