'use client';

/**
 * auth.forgot (spec §3, screen 047, mock 047_K11_Forgot_Password.png) —
 * TASK 31, Part A. Real content, replacing the auto-generated stub.
 *
 * Always shows the same generic confirmation regardless of whether the
 * email is actually registered — the backend already protects against
 * enumeration (`forgotPassword` always returns the same 200, TASK 17
 * confirmed); this page must not undo that with a client-side tell (e.g.
 * a different message for a real vs. made-up email, or an error toast on
 * "not found" — there is no such outcome to distinguish).
 *
 * Visual design adapted from the unified /sign-in page (direct user
 * request) — same gradient backdrop, elevated card, icon-led input and
 * rounded-full CTA, not a separately-invented look for this one screen.
 */
import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Mail, CheckCircle2, Info } from 'lucide-react';
import { customerForgotPasswordSchema } from '@/lib/validations/customerAuth';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { useLocalization } from '@/providers/LocalizationProvider';
import { vmsg } from '@/lib/validations/messages';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CustomerLanguageToggle } from '@/components/shared/CustomerLanguageToggle';

export default function ForgotPasswordPage() {
  const { forgotPassword } = useCustomerAuth();
  const { t } = useLocalization();
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(customerForgotPasswordSchema) });

  async function onSubmit(values) {
    setSubmitting(true);
    try {
      await forgotPassword(values.email);
    } catch {
      // Even a network/unexpected error still shows the same confirmation
      // — the real backend call is fire-and-forget from the server's own
      // perspective too (controllers/customer.auth.controller.js always
      // returns 200), so there is no distinct "it failed" state to show
      // here that wouldn't itself be a tell.
    }
    setSubmitting(false);
    setSubmitted(true);
  }

  return (
    <div className="relative flex min-h-dvh items-center justify-center bg-gradient-to-b from-accent/50 to-background px-4 py-10">
      <CustomerLanguageToggle className="absolute right-4 top-4 z-20" />
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <Link href="/home" aria-label="LocalGifts, Home" className="mx-auto block w-fit">
            <Image src="/brand/localgifts-logo.svg" alt="LocalGifts" width={216} height={66} priority className="block mix-blend-multiply" />
          </Link>
          {submitted ? (
            <>
              <h1 className="mt-4 text-2xl font-bold text-navy">{t('auth.forgot.check_email_title', 'Check your email')}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{t('auth.forgot.check_email_desc', "If that email is registered, we've sent a reset link.")}</p>
            </>
          ) : (
            <>
              <h1 className="mt-4 text-2xl font-bold text-navy">{t('auth.forgot.title', 'Forgot password?')}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{t('auth.forgot.subtitle', "Enter your email and we'll send you a reset link.")}</p>
            </>
          )}
        </div>

        <div className="rounded-3xl bg-background p-6 shadow-lg ring-1 ring-black/5">
          {submitted ? (
            <div className="space-y-4 text-center">
              <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-accent">
                <CheckCircle2 className="size-7 text-primary" />
              </div>
              <Link href="/sign-in" className="block text-sm font-semibold text-primary">{t('auth.reset.back_to_sign_in', 'Back to sign in')}</Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="email" className="text-sm font-semibold">{t('auth.forgot.email_label', 'Email')}</label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                  <Input id="email" type="email" placeholder="you@example.com" autoComplete="email" className="h-11 rounded-xl border-transparent bg-muted pl-10 focus-visible:bg-background" {...register('email')} />
                </div>
                {errors.email && <p className="text-xs text-destructive">{vmsg(t, errors.email)}</p>}
              </div>

              <Button type="submit" disabled={submitting} size="lg" className="w-full rounded-full">
                {submitting ? t('auth.forgot.sending_button', 'Sending…') : t('auth.forgot.send_button', 'Send reset link')}
              </Button>

              <Link href="/sign-in" className="block text-center text-sm font-medium text-primary">{t('auth.reset.back_to_sign_in', 'Back to sign in')}</Link>
            </form>
          )}
        </div>

        {!submitted && (
          <p className="mt-5 flex items-center justify-center gap-1 text-center text-xs text-muted-foreground">
            <Info className="size-3.5" />
            {t('auth.forgot.expiry_note', 'The link can only be used once and expires after a short time.')}
          </p>
        )}
      </div>
    </div>
  );
}
