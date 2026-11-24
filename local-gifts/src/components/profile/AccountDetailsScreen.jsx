'use client';

/**
 * profile.details (spec §3, screen 033, mock 033_22_Account_Details.png)
 * — TASK 31, Part C.
 *
 * Email is READ-ONLY — a deliberate decision, not a default. Changing a
 * Supabase Auth email is its own real flow (re-verification of the new
 * address, a distinct confirmation-link email) with no corresponding
 * screen anywhere in the spec's 55-screen set — building it would be
 * exactly the kind of unspec'd extra feature the project's "no extra
 * features" posture (spec's own Required Outcome line) argues against.
 * Only Name is genuinely editable, via "Save changes".
 *
 * "Verified" badge shown unconditionally — investigated, not assumed:
 * this app's own real auth flow (CustomerAuthProvider.jsx's own doc
 * comment) never issues a session to an unconfirmed account — register()
 * requires clicking the emailed verification link before a real sign-in
 * is possible at all, and Google sign-in is inherently pre-verified. Any
 * customer who can reach this screen (a real session) is, by construction,
 * already verified — no separate `email_confirmed_at` lookup needed to
 * make this claim accurate.
 *
 * Password "Change" is a genuinely different mechanism from Part A's
 * token-based reset flow — see CustomerAuthProvider.jsx:changePassword's
 * own doc comment. Inline expand-in-place form (no old-password field —
 * the active session itself is the proof of identity), not a separate
 * route/page — matches this app's own established "inline correction"
 * pattern (GivenDetailScreen.jsx's Delivery-Failed "Edit email & resend").
 */
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'motion/react';
import { ShieldCheck, Eye, EyeOff, Lock } from 'lucide-react';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { useMeQuery, useUpdateProfileMutation } from '@/hooks/useCustomerProfile';
import { PageHeader } from '@/components/customer/PageHeader';
import { FormSkeleton } from '@/components/shared/Skeletons';
import { ErrorState } from '@/components/shared/ErrorState';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLocalization } from '@/providers/LocalizationProvider';

export function AccountDetailsScreen() {
  const router = useRouter();
  const { t } = useLocalization();
  const { data, isLoading, isError } = useMeQuery();
  const updateProfile = useUpdateProfileMutation();
  const [name, setName] = useState(null); // null = not yet initialized from real data
  const [changingPassword, setChangingPassword] = useState(false);

  const effectiveName = name ?? data?.name ?? '';
  const dirty = name !== null && name !== data?.name;

  function handleSave() {
    if (!dirty || !effectiveName.trim()) return;
    updateProfile.mutate({ name: effectiveName.trim() });
  }

  return (
    <div className="mx-auto w-full max-w-lg pb-8">
      <PageHeader onBack={() => router.back()}>
        <h1 className="text-center text-sm font-medium">{t('profile.account_details', 'Account details')}</h1>
      </PageHeader>

      <div className="space-y-5 p-4">
        {isLoading ? (
          <FormSkeleton fields={3} />
        ) : isError ? (
          <ErrorState title={t('profile.error_details', 'Could not load details')} />
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
            className="space-y-5"
          >
            <div>
              <h2 className="mb-2 text-sm font-semibold">{t('profile.personal_info', 'Personal information')}</h2>
              <div className="divide-y divide-border rounded-2xl bg-background shadow-sm ring-1 ring-black/5">
                <div className="space-y-1.5 p-3.5">
                  <label htmlFor="name" className="text-xs font-medium text-muted-foreground">{t('profile.name', 'Name')}</label>
                  <Input id="name" value={effectiveName} onChange={(e) => setName(e.target.value)} className="focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2" />
                </div>
                <div className="space-y-1.5 p-3.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="email" className="text-xs font-medium text-muted-foreground">{t('profile.email', 'Email')}</label>
                    <span className="flex items-center gap-1 text-xs font-medium text-emerald-600">
                      <ShieldCheck className="size-3" aria-hidden="true" /> {t('profile.verified', 'Verified')}
                    </span>
                  </div>
                  <Input id="email" value={data?.email ?? ''} disabled readOnly className="text-muted-foreground focus-visible:ring-0 focus-visible:ring-offset-0" />
                </div>
              </div>
            </div>

            <div>
              <h2 className="mb-2 text-sm font-semibold">{t('profile.security', 'Security')}</h2>
              {/* motion.dev, direct user request — the inline password form
                  now animates open/closed (height+opacity) instead of an
                  instant swap. */}
              <div className="overflow-hidden rounded-2xl bg-background p-3.5 shadow-sm ring-1 ring-black/5">
                <AnimatePresence mode="wait" initial={false}>
                  {changingPassword ? (
                    <motion.div
                      key="form"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.2, ease: 'easeOut' }}
                    >
                      <ChangePasswordForm onDone={() => setChangingPassword(false)} t={t} />
                    </motion.div>
                  ) : (
                    <motion.div
                      key="summary"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.2, ease: 'easeOut' }}
                      className="flex items-center justify-between"
                    >
                      <div>
                        <p className="text-xs font-medium text-muted-foreground">{t('profile.password', 'Password')}</p>
                        <p className="text-sm">••••••••</p>
                      </div>
                      <button type="button" onClick={() => setChangingPassword(true)} className="text-sm font-medium text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 rounded-md px-2 py-1 -mr-2">
                        {t('profile.password.change', 'Change')}
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            <p className="flex items-start gap-2 rounded-2xl bg-accent px-3.5 py-2.5 text-xs text-muted-foreground">
              {t('profile.notice', 'We\'ll email you when important account details change.')}
            </p>

            <div aria-live="polite">
              <AnimatePresence>
                {updateProfile.isError && (
                  <motion.p
                    key="error"
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    role="alert"
                    className="text-sm text-destructive"
                  >
                    {t('profile.save_error', 'Could not save changes, please try again.')}
                  </motion.p>
                )}
                {updateProfile.isSuccess && !dirty && (
                  <motion.p
                    key="success"
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="text-sm text-primary"
                  >
                    {t('profile.save_success', 'Changes saved.')}
                  </motion.p>
                )}
              </AnimatePresence>
            </div>

            <Button className="w-full rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2" disabled={!dirty || updateProfile.isPending} onClick={handleSave}>
              {updateProfile.isPending ? t('profile.saving', 'Saving…') : t('profile.save', 'Save changes')}
            </Button>
          </motion.div>
        )}
      </div>
    </div>
  );
}

function ChangePasswordForm({ onDone, t }) {
  const { changePassword } = useCustomerAuth();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);

  const tooShort = password.length > 0 && password.length < 8;
  const mismatch = confirm.length > 0 && password !== confirm;
  const canSubmit = password.length >= 8 && password === confirm && !pending;

  async function handleSubmit() {
    if (!canSubmit) return;
    setPending(true);
    setError(null);
    try {
      await changePassword(password);
      onDone();
    } catch {
      setError(t('profile.password.error', 'Could not update your password, please try again.'));
      setPending(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <label htmlFor="newPassword" className="text-xs font-medium text-muted-foreground">{t('profile.password.new', 'New password')}</label>
        <div className="relative">
          <Lock className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input id="newPassword" type={show ? 'text' : 'password'} autoComplete="new-password" className="px-9 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2" value={password} onChange={(e) => setPassword(e.target.value)} />
          <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? t('profile.password.hide', 'Hide password') : t('profile.password.show', 'Show password')} aria-pressed={show} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 rounded-md p-1">
            {show ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
          </button>
        </div>
        <div aria-live="polite">
          {tooShort && <p className="text-xs text-destructive">{t('profile.password.too_short', 'At least 8 characters')}</p>}
        </div>
      </div>
      <div className="space-y-1.5">
        <label htmlFor="confirmNewPassword" className="text-xs font-medium text-muted-foreground">{t('profile.password.confirm', 'Confirm new password')}</label>
        <Input id="confirmNewPassword" type={show ? 'text' : 'password'} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2" />
        <div aria-live="polite">
          {mismatch && <p className="text-xs text-destructive">{t('profile.password.mismatch', 'Passwords do not match')}</p>}
        </div>
      </div>
      <div aria-live="assertive">
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      </div>
      <div className="flex gap-2">
        <Button className="flex-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2" disabled={!canSubmit} onClick={handleSubmit}>
          {pending ? t('profile.password.updating', 'Updating…') : t('profile.password.update_btn', 'Update password')}
        </Button>
        <Button variant="outline" className="flex-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2" onClick={onDone}>{t('profile.cancel', 'Cancel')}</Button>
      </div>
    </div>
  );
}
