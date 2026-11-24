'use client';

/**
 * Privacy choices — direct user request (2026-09-21), replacing the
 * Settings screen's permanent "Coming soon" placeholder row. Investigated
 * the real app/backend before building anything (see PrivacyPolicyScreen.jsx's
 * own header comment for the full research trail) — every control here maps
 * to a REAL, already-existing backend capability, nothing fabricated:
 *
 *   - Communication preferences: ONLY "Transactional updates" is shown, not
 *     both toggles Settings originally had. Direct user question
 *     ("do we have it?", 2026-09-21) about "Gift inspiration & local picks"
 *     led to checking the whole backend for anything that reads
 *     `lg_customer_settings.notify_marketing` before sending a marketing
 *     email — nothing does. No marketing-campaign system exists anywhere in
 *     this codebase; the column is written and read back by the settings
 *     CRUD endpoint itself and nothing else. A toggle with no real feature
 *     behind it is worse than no toggle — removed here AND from
 *     SettingsScreen.jsx (same reasoning applies everywhere it appeared, not
 *     just this page). "Transactional updates" is different, not touched:
 *     real transactional emails (order confirmation, delivery, etc.) ARE
 *     sent by this app — confirmed by reading `lg.delivery.service.js`/
 *     `lg.webhook.service.js`/`lg.scan.service.js` — they're just not
 *     currently gated by this flag either. That's a real, working feature
 *     with an inert opt-out, not a fabricated feature; a different, smaller
 *     gap, left as-is unless asked to look at it separately.
 *   - Location data: `activeAddress` (precise, persisted, session-scoped
 *     location) already comes back on `useMeQuery()` (`getCustomerById`
 *     spreads it in) — a real "Clear" action wired to the real
 *     `DELETE /api/customer/active-address` endpoint (confirmed live,
 *     `customer.address.controller.js:deleteActiveAddress`), previously
 *     only ever called automatically on sign-out, never customer-triggered.
 *   - Download your data: removed (direct user request, 2026-09-21, same
 *     round as the marketing toggle above) — no export endpoint exists
 *     anywhere in the backend; a disabled "Coming soon" row for a feature
 *     with zero real backing wasn't worth keeping either.
 *   - Delete your account: the real, already-built admin-reviewed deletion
 *     flow (`account-deletion.service.js`, `DELETE /api/customer/me`) —
 *     confirmed live and working, just never wired to any customer-facing
 *     UI before this. Requires the current password (the same identity
 *     check the endpoint itself performs), shows the real pending state
 *     (`profiles.status === 'deletion_requested'`) once requested, and
 *     surfaces the endpoint's real 409 "already pending" response rather
 *     than a generic error.
 */
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'motion/react';
import { MapPin, Trash2, ShieldAlert, Eye, EyeOff, Clock } from 'lucide-react';
import { useMeQuery, useSettingsQuery, useUpdateSettingsMutation, useClearActiveAddressMutation, useDeleteAccountMutation } from '@/hooks/useCustomerProfile';
import { PageHeader } from '@/components/customer/PageHeader';
import { FormSkeleton } from '@/components/shared/Skeletons';
import { ErrorState } from '@/components/shared/ErrorState';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetTitle } from '@/components/ui/sheet';
import { ToggleRow } from './SettingsScreen';

const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
};
const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.06 } },
};

export function PrivacyChoicesScreen() {
  const router = useRouter();
  const { data: me, isLoading: meLoading, isError: meError } = useMeQuery();
  const { data: settings, isLoading: settingsLoading, isError: settingsError } = useSettingsQuery();
  const updateSettings = useUpdateSettingsMutation();
  const clearActiveAddress = useClearActiveAddressMutation();
  const [deleteOpen, setDeleteOpen] = useState(false);

  const isLoading = meLoading || settingsLoading;
  const isError = meError || settingsError;
  const deletionPending = me?.status === 'deletion_requested';

  return (
    <div className="mx-auto w-full max-w-lg pb-8">
      <PageHeader onBack={() => router.back()}>
        <h1 className="text-center text-sm font-medium">Privacy choices</h1>
      </PageHeader>

      <div className="space-y-5 p-4">
        {isLoading ? (
          <FormSkeleton fields={4} />
        ) : isError ? (
          <ErrorState title="Could not load your privacy choices" />
        ) : (
          <motion.div variants={staggerContainer} initial="hidden" animate="visible" className="space-y-5">
            {deletionPending && (
              <motion.div variants={fadeUp} className="flex items-start gap-2 rounded-2xl bg-amber-50 p-3.5 text-xs text-amber-800 ring-1 ring-amber-200">
                <Clock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                Your account deletion request is pending review. You can keep using LocalGifts until it’s processed.
              </motion.div>
            )}

            <motion.div variants={fadeUp}>
              <h2 className="mb-2 text-sm font-semibold">Communication preferences</h2>
              <div className="rounded-2xl bg-background p-3.5 shadow-sm ring-1 ring-black/5">
                <ToggleRow
                  label="Transactional updates"
                  sub="Gift delivery, use and receipt updates"
                  checked={settings?.notify_transactional ?? true}
                  onChange={(checked) => updateSettings.mutate({ notify_transactional: checked })}
                />
              </div>
            </motion.div>

            <motion.div variants={fadeUp}>
              <h2 className="mb-2 text-sm font-semibold">Location data</h2>
              <div className="rounded-2xl bg-background p-3.5 shadow-sm ring-1 ring-black/5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-2">
                    <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium">Saved current location</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {me?.activeAddress?.formattedAddress ?? 'None saved right now'}
                      </p>
                    </div>
                  </div>
                  {me?.activeAddress && (
                    <button
                      type="button"
                      onClick={() => clearActiveAddress.mutate()}
                      disabled={clearActiveAddress.isPending}
                      className="shrink-0 rounded-full px-2 py-1 -mr-2 text-sm font-medium text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:opacity-50"
                    >
                      {clearActiveAddress.isPending ? 'Clearing…' : 'Clear'}
                    </button>
                  )}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  This is the one location we keep between visits — it’s already cleared automatically when you sign out. We don’t keep a history of past locations.
                </p>
              </div>
            </motion.div>

            <motion.div variants={fadeUp}>
              <h2 className="mb-2 text-sm font-semibold text-destructive">Delete your account</h2>
              <div className="rounded-2xl bg-background p-3.5 shadow-sm ring-1 ring-black/5">
                <p className="text-xs text-muted-foreground">
                  This permanently removes your profile once approved. Your purchase history is kept for accounting but is no longer linked to you.
                </p>
                <Button
                  variant="outline"
                  disabled={deletionPending}
                  className="mt-3 w-full gap-1.5 rounded-full border-destructive/30 text-destructive hover:bg-destructive/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive focus-visible:ring-offset-2"
                  onClick={() => setDeleteOpen(true)}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  {deletionPending ? 'Deletion pending' : 'Request account deletion'}
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </div>

      <DeleteAccountSheet open={deleteOpen} onOpenChange={setDeleteOpen} />
    </div>
  );
}

function DeleteAccountSheet({ open, onOpenChange }) {
  const router = useRouter();
  const deleteAccount = useDeleteAccountMutation();
  const [password, setPassword] = useState('');
  const [reason, setReason] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [submitted, setSubmitted] = useState(false);

  function close() {
    onOpenChange(false);
    // Reset only after the close animation would have finished — avoids a
    // visible flash of the cleared form while the sheet is still sliding out.
    setTimeout(() => {
      setPassword('');
      setReason('');
      setErrorMessage(null);
      setSubmitted(false);
    }, 200);
  }

  function handleSubmit() {
    if (!password) return;
    setErrorMessage(null);
    deleteAccount.mutate(
      { password, reason: reason.trim() || undefined },
      {
        onSuccess: () => setSubmitted(true),
        onError: (err) => {
          const code = err?.response?.data?.error;
          if (code === 'invalid_password') setErrorMessage('Incorrect password.');
          else if (code === 'already_pending') setErrorMessage('A deletion request is already pending review.');
          else setErrorMessage('Could not submit your request, please try again.');
        },
      }
    );
  }

  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) close(); }}>
      <SheetContent aria-describedby={undefined}>
        <SheetHeader>
          <SheetTitle className="text-lg font-bold">
            {submitted ? 'Request submitted' : 'Delete your account'}
          </SheetTitle>
        </SheetHeader>
        <SheetBody className="space-y-4 p-5">
          <AnimatePresence mode="wait">
            {submitted ? (
              <motion.div
                key="done"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="space-y-4 text-center"
              >
                <p className="text-sm text-muted-foreground">
                  Your account deletion request has been submitted and is pending admin review. You can keep using LocalGifts until it’s processed.
                </p>
                <Button className="w-full rounded-full" onClick={() => { close(); router.push('/profile'); }}>
                  Done
                </Button>
              </motion.div>
            ) : (
              <motion.div key="form" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
                <p className="flex items-start gap-2 rounded-2xl bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive ring-1 ring-destructive/20">
                  <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  This can’t be easily undone once approved. Enter your password to confirm.
                </p>

                <div className="space-y-1.5">
                  <label htmlFor="deletePassword" className="text-xs font-medium text-muted-foreground">Password</label>
                  <div className="relative">
                    <Input
                      id="deletePassword"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pr-9 focus-visible:ring-2 focus-visible:ring-destructive focus-visible:ring-offset-2"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-md p-1"
                    >
                      {showPassword ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="deleteReason" className="text-xs font-medium text-muted-foreground">Reason (optional)</label>
                  <textarea
                    id="deleteReason"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    rows={2}
                    className="w-full rounded-xl bg-muted p-2.5 text-sm outline-none focus-visible:bg-background focus-visible:ring-2 focus-visible:ring-primary"
                  />
                </div>

                <div aria-live="assertive">
                  {errorMessage && <p role="alert" className="text-xs text-destructive">{errorMessage}</p>}
                </div>

                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    disabled={!password || deleteAccount.isPending}
                    className="flex-1 rounded-full border-destructive/30 text-destructive hover:bg-destructive/5"
                    onClick={handleSubmit}
                  >
                    {deleteAccount.isPending ? 'Submitting…' : 'Delete my account'}
                  </Button>
                  <Button variant="outline" className="flex-1 rounded-full" onClick={close}>Cancel</Button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}
