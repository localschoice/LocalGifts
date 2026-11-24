'use client';

/**
 * auth.reset (spec §3, screen 048, mock 048_K12_Reset_Password.png) —
 * TASK 31, Part A & Bug #7 fix.
 *
 * Robust password reset flow:
 * 1. Supports query parameter `token_hash` (primary link from backend email),
 *    hash fragment `#access_token=...&type=recovery` (Supabase direct redirect/tests),
 *    query parameter `access_token`, PKCE `code`, or an active recovery session.
 * 2. Crucially, does NOT consume the one-time OTP token on initial page load / GET
 *    request. This prevents email pre-fetchers and security scanners (such as
 *    Microsoft 365 Defender SafeLinks in Outlook and link scanners in Gmail) from
 *    burning the token before the user actually submits their new password.
 * 3. The token is submitted atomically to `POST /api/auth/reset-password` along with
 *    the new password.
 * 4. Used or expired tokens safely surface the distinct expired error with a link
 *    to request a new one. Missing/malformed links show the "not valid" screen.
 * 5. Full EN and NL localization support via `useLocalization()`.
 */
import { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Lock, Eye, EyeOff, CheckCircle2 } from 'lucide-react';
import { customerResetPasswordSchema } from '@/lib/validations/customerAuth';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { supabase as customerSupabase } from '@/lib/supabase/client';
import { useLocalization } from '@/providers/LocalizationProvider';
import { vmsg } from '@/lib/validations/messages';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CustomerLanguageToggle } from '@/components/shared/CustomerLanguageToggle';

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPasswordContent />
    </Suspense>
  );
}

function ResetPasswordContent() {
  const { resetPassword } = useCustomerAuth();
  const { t } = useLocalization();
  const searchParams = useSearchParams();

  // tokenState:
  //   undefined = verifying / extracting token on mount
  //   null      = no token found (malformed / direct visit)
  //   { type: 'token_hash' | 'access_token', value: string } = token present
  const [tokenState, setTokenState] = useState(undefined);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null); // 'expired' | 'generic' | null
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    let active = true;

    async function detectToken() {
      // 1. Query param token_hash (primary email link from sendPasswordReset)
      const tokenHash = searchParams.get('token_hash');
      const type = searchParams.get('type');
      if (tokenHash && (!type || type === 'recovery')) {
        if (active) setTokenState({ type: 'token_hash', value: tokenHash });
        return;
      }

      // 2. Query param access_token
      const qAccessToken = searchParams.get('access_token');
      if (qAccessToken) {
        if (active) setTokenState({ type: 'access_token', value: qAccessToken });
        return;
      }

      // 3. Hash fragment #access_token=...&type=recovery (Supabase redirect, test suites)
      if (typeof window !== 'undefined' && window.location.hash) {
        const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
        const hAccessToken = hashParams.get('access_token');
        const hType = hashParams.get('type');
        if (hAccessToken && (!hType || hType === 'recovery')) {
          if (active) setTokenState({ type: 'access_token', value: hAccessToken });
          return;
        }
      }

      // 4. PKCE code exchange
      const code = searchParams.get('code');
      if (code) {
        try {
          const { data, error } = await customerSupabase.auth.exchangeCodeForSession(code);
          if (!error && data?.session?.access_token) {
            if (active) setTokenState({ type: 'access_token', value: data.session.access_token });
            return;
          }
        } catch {
          // ignore and fall through
        }
      }

      // 5. Existing active session from localStorage
      try {
        const { data } = await customerSupabase.auth.getSession();
        if (data?.session?.access_token) {
          if (active) setTokenState({ type: 'access_token', value: data.session.access_token });
          return;
        }
      } catch {
        // ignore and fall through
      }

      // No token found at all
      if (active) setTokenState(null);
    }

    detectToken();

    return () => {
      active = false;
    };
  }, [searchParams]);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(customerResetPasswordSchema) });

  async function onSubmit(values) {
    if (!tokenState) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await resetPassword({ [tokenState.type]: tokenState.value }, values.password);
      setSuccess(true);
    } catch (err) {
      const isExpired = err.status === 400 && /invalid or has expired/i.test(err.body?.message ?? '');
      const isDisabled = err.status === 403 && err.body?.code === 'account_disabled';
      setSubmitError(isDisabled ? 'disabled' : isExpired ? 'expired' : 'generic');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-dvh items-center justify-center bg-background px-4">
      <CustomerLanguageToggle className="absolute right-4 top-4 z-20" />
      <div className="w-full max-w-sm space-y-6">
        <div className="space-y-2 text-center">
          <Link href="/home" aria-label="LocalGifts, Home" className="mx-auto block w-fit">
            <Image src="/brand/localgifts-logo.svg" alt="Locals Choice" width={216} height={66} priority className="block mix-blend-multiply" />
          </Link>
        </div>

        {success ? (
          <div className="space-y-4 text-center">
            <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-accent">
              <CheckCircle2 className="size-7 text-primary" />
            </div>
            <div className="space-y-1">
              <h1 className="text-xl font-bold">{t('auth.reset.success_title', 'Password updated')}</h1>
              <p className="text-sm text-muted-foreground">{t('auth.reset.success_desc', 'You can now sign in with your new password.')}</p>
            </div>
            <Button className="w-full" render={<Link href="/sign-in" />} nativeButton={false}>
              {t('auth.reset.continue_sign_in', 'Continue to sign in')}
            </Button>
          </div>
        ) : tokenState === null ? (
          <div className="space-y-4 text-center">
            <h1 className="text-xl font-bold">{t('auth.reset.invalid_title', "This reset link isn't valid")}</h1>
            <p className="text-sm text-muted-foreground">{t('auth.reset.invalid_desc', 'It may be malformed or already used. Request a new one below.')}</p>
            <Button className="w-full" render={<Link href="/forgot-password" />} nativeButton={false}>
              {t('auth.reset.request_new_link', 'Request a new link')}
            </Button>
          </div>
        ) : tokenState === undefined ? null : (
          <>
            <div className="space-y-2 text-center">
              <h1 className="text-xl font-bold">{t('auth.reset.title', 'Create a new password')}</h1>
              <p className="text-sm text-muted-foreground">{t('auth.reset.subtitle', "Choose a password you haven't used before.")}</p>
            </div>

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="password" className="text-sm font-medium">{t('auth.reset.new_password', 'New password')}</label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input id="password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" className="px-9" {...register('password')} />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
                {errors.password ? (
                  <p className="text-xs text-destructive">{vmsg(t, errors.password)}</p>
                ) : (
                  <p className="text-xs text-muted-foreground">{t('auth.reset.password_min', 'At least 8 characters')}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="confirmPassword" className="text-sm font-medium">{t('auth.reset.confirm_password', 'Confirm password')}</label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input id="confirmPassword" type={showPassword ? 'text' : 'password'} autoComplete="new-password" className="px-9" {...register('confirmPassword')} />
                </div>
                {errors.confirmPassword && <p className="text-xs text-destructive">{vmsg(t, errors.confirmPassword)}</p>}
              </div>

              {submitError === 'expired' && (
                <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {t('auth.reset.expired_error', 'This reset link has expired.')}{' '}
                  <Link href="/forgot-password" className="underline font-semibold">
                    {t('auth.reset.request_new_one', 'Request a new one')}
                  </Link>.
                </p>
              )}
              {submitError === 'disabled' && (
                <p role="alert" data-testid="reset-disabled" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {t('auth.reset.disabled_error', 'This account has been disabled, so its password cannot be reset. If you think this is a mistake, contact support@localgifts.nl.')}
                </p>
              )}
              {submitError === 'generic' && (
                <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {t('auth.reset.generic_error', 'Could not reset your password, please try again.')}
                </p>
              )}

              <Button type="submit" disabled={submitting} className="w-full">
                {submitting ? t('auth.reset.submitting', 'Resetting…') : t('auth.reset.submit', 'Reset password')}
              </Button>

              <Link href="/sign-in" className="block text-center text-sm font-medium text-primary">
                {t('auth.reset.back_to_sign_in', 'Back to sign in')}
              </Link>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
