'use client';

/**
 * Review #11 (Admin-assisted onboarding) — the LocalGifts page a business
 * owner lands on from the hand-over email, to set their password and take
 * over the account an admin created with them. Public (no session): the
 * invite token in the URL is the credential, completed through the same
 * `POST /api/business/accept-invite` the platform already uses.
 *
 * Language comes from the link itself (`?locale=nl|en`, set by the email, which
 * is sent in the account's own locale) so the page matches the email.
 */
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Lock, Eye, EyeOff, CheckCircle2 } from 'lucide-react';
import { customerResetPasswordSchema } from '@/lib/validations/customerAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { BusinessLanguageToggle } from '@/components/shared/BusinessLanguageToggle';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

const COPY = {
  en: {
    title: 'Set your password',
    subtitle: 'Choose a password to activate your LocalGifts business account.',
    password: 'New password',
    confirm: 'Confirm password',
    min: 'At least 8 characters',
    submit: 'Set password',
    submitting: 'Saving…',
    successTitle: 'Your account is ready',
    successBody: 'Your password is set. Sign in to manage your business on LocalGifts.',
    signIn: 'Continue to sign in',
    invalidTitle: 'This link is no longer valid',
    invalidBody: 'The invite link has expired or was already used. Ask the person who onboarded you to send a new one.',
    missingBody: 'This link is missing its invite token. Please use the link from your email.',
    error: 'Could not set your password, please try again.',
    show: 'Show password',
    hide: 'Hide password',
  },
  nl: {
    title: 'Stel je wachtwoord in',
    subtitle: 'Kies een wachtwoord om je LocalGifts-bedrijfsaccount te activeren.',
    password: 'Nieuw wachtwoord',
    confirm: 'Bevestig wachtwoord',
    min: 'Minimaal 8 tekens',
    submit: 'Wachtwoord instellen',
    submitting: 'Opslaan…',
    successTitle: 'Je account is klaar',
    successBody: 'Je wachtwoord is ingesteld. Log in om je bedrijf op LocalGifts te beheren.',
    signIn: 'Doorgaan naar inloggen',
    invalidTitle: 'Deze link is niet meer geldig',
    invalidBody: 'De uitnodigingslink is verlopen of al gebruikt. Vraag degene die je heeft aangemeld om een nieuwe te sturen.',
    missingBody: 'Deze link mist zijn uitnodigingscode. Gebruik de link uit je e-mail.',
    error: 'Kon je wachtwoord niet instellen, probeer het opnieuw.',
    show: 'Wachtwoord tonen',
    hide: 'Wachtwoord verbergen',
  },
};

export default function SetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <SetPasswordContent />
    </Suspense>
  );
}

function SetPasswordContent() {
  const params = useSearchParams();
  const token = params.get('token');
  const t = COPY[params.get('locale') === 'en' ? 'en' : 'nl'];

  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState(null); // null | 'done' | 'invalid' | 'error'

  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(customerResetPasswordSchema) });

  async function onSubmit(values) {
    setSubmitting(true);
    try {
      const res = await fetch(`${API_URL}/api/business/accept-invite`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password: values.password }),
      });
      setStatus(res.ok ? 'done' : res.status === 410 || res.status === 409 ? 'invalid' : 'error');
    } catch {
      setStatus('error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-dvh items-center justify-center bg-gradient-to-b from-accent/50 to-background px-4 py-10">
      <BusinessLanguageToggle className="absolute right-4 top-4 z-20" />
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <Link href="/business/home" aria-label="LocalGifts Business, Home" className="mx-auto block w-fit" data-testid="business-logo-link"><Image src="/brand/localgifts-business-logo.png" alt="LocalGifts Business" width={216} height={62} priority className="mx-auto block mix-blend-multiply" data-logo="business" /></Link>
        </div>

        <div className="rounded-3xl bg-background p-6 shadow-lg ring-1 ring-black/5">
          {!token || status === 'invalid' ? (
            <div className="space-y-3 text-center">
              <h1 className="text-xl font-bold text-navy">{t.invalidTitle}</h1>
              <p className="text-sm text-muted-foreground">{token ? t.invalidBody : t.missingBody}</p>
            </div>
          ) : status === 'done' ? (
            <div className="space-y-4 text-center">
              <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-accent">
                <CheckCircle2 className="size-7 text-primary" />
              </div>
              <h1 className="text-xl font-bold text-navy">{t.successTitle}</h1>
              <p className="text-sm text-muted-foreground">{t.successBody}</p>
              <Button className="w-full rounded-full" size="lg" render={<Link href="/sign-in?next=/business" />} nativeButton={false}>
                {t.signIn}
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div className="space-y-1 text-center">
                <h1 className="text-xl font-bold text-navy">{t.title}</h1>
                <p className="text-sm text-muted-foreground">{t.subtitle}</p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="password" className="text-sm font-semibold">{t.password}</label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                  <Input id="password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" className="h-11 rounded-xl border-transparent bg-muted pl-10 pr-10 focus-visible:bg-background" {...register('password')} />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? t.hide : t.show}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
                {errors.password ? <p className="text-xs text-destructive">{errors.password.message}</p> : <p className="text-xs text-muted-foreground">{t.min}</p>}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="confirmPassword" className="text-sm font-semibold">{t.confirm}</label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                  <Input id="confirmPassword" type={showPassword ? 'text' : 'password'} autoComplete="new-password" className="h-11 rounded-xl border-transparent bg-muted pl-10 focus-visible:bg-background" {...register('confirmPassword')} />
                </div>
                {errors.confirmPassword && <p className="text-xs text-destructive">{errors.confirmPassword.message}</p>}
              </div>

              {status === 'error' && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{t.error}</p>}

              <Button type="submit" disabled={submitting} size="lg" className="w-full rounded-full">
                {submitting ? t.submitting : t.submit}
              </Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
