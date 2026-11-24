'use client';

/**
 * PayoutDetailsForm — the one real payout-details form, extracted so it
 * can be reused wherever a business needs to enter/edit bank details, not
 * just the onboarding wizard. Direct user report: the Settings page
 * (`more/payouts/page.js`) had its own much plainer inline form (bare
 * `<Input>`s, no icon/description/verification badge/security copy) —
 * visibly worse than the onboarding step's, and a second, drifting copy of
 * the same fields/validation. This is now the ONE implementation both
 * places render.
 *
 * Self-contained: fetches/updates payout details itself, does the real
 * IBAN checksum validation (`@/lib/iban`, the same shared util onboarding
 * and settings both already use), and calls `onSuccess()` once saved — the
 * caller decides what "success" means (navigate to the next onboarding
 * step, or just close a modal).
 */
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Landmark, ShieldCheck, AlertCircle, ArrowRight, Loader2, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { usePayoutDetails, useUpdatePayoutDetails } from '@/hooks/usePayouts';
import { isValidIban } from '@/lib/iban';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

function cleanIban(val) {
  return (val || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

function formatIbanDisplay(val) {
  const raw = cleanIban(val);
  return raw.replace(/(.{4})/g, '$1 ').trim();
}

/**
 * @param {{
 *   locale?: 'nl'|'en',
 *   submitLabel?: string,
 *   submittingLabel?: string,
 *   onSuccess?: (details: object) => void,
 *   showHeading?: boolean,
 * }} props
 */
// A `locale` prop is still harmlessly accepted (unused) for backward-compat
// with existing callers outside this task's scope (e.g.
// `more/payouts/page.js` passes `locale={businessSession?.locale === 'nl'
// ? 'nl' : 'en'}`) — this form now reads the real locale itself via
// `useBusinessLocalization()`, which reads that exact same
// `businessSession.locale` value under the hood, so behavior is unchanged
// for that caller too. `submitLabel`/`submittingLabel` stay as plain
// caller-supplied overrides (out of this task's scope to translate at
// their call sites) when provided; the dictionary-driven defaults below
// only apply when the caller doesn't pass one.
export function PayoutDetailsForm({
  submitLabel,
  submittingLabel,
  onSuccess,
  showHeading = true,
  beforeSubmit = null,
}) {
  const { t } = useBusinessLocalization();
  const { data: payoutData, isLoading: payoutLoading } = usePayoutDetails();
  const updateDetails = useUpdatePayoutDetails();

  const [accountHolderName, setAccountHolderName] = useState('');
  const [iban, setIban] = useState('');
  const [bankName, setBankName] = useState('');
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (payoutData?.details) {
      const d = payoutData.details;
      if (d.account_holder_name) setAccountHolderName(d.account_holder_name);
      if (d.iban) setIban(formatIbanDisplay(d.iban));
      if (d.bank_name) setBankName(d.bank_name);
      setAgree(true);
    }
  }, [payoutData]);

  // Direct user report ("when there is an error it is written at the top
  // and i can't see it so i feel like i am stuck") — the inline banner
  // above the form isn't enough on its own on a page tall enough to
  // scroll it out of view. A toast is a second, harder-to-miss signal for
  // the exact same message, on BOTH surfaces that render this form
  // (onboarding step + Settings modal) since it lives here once.
  function fail(message) {
    setError(message);
    toast.error(message);
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    const rawHolder = accountHolderName.trim();
    const rawIban = cleanIban(iban);
    const rawBank = bankName.trim();

    if (!rawHolder) {
      fail(t('onboarding.payout.accountHolderRequired', 'Account holder name is required.'));
      return;
    }
    if (!rawIban || !isValidIban(rawIban)) {
      fail(t('w05.validation.iban', 'Check your IBAN and try again.'));
      return;
    }
    if (!rawBank) {
      fail(t('onboarding.payout.bankNameRequired', 'Bank name is required.'));
      return;
    }
    if (!agree) {
      fail(t('onboarding.payout.agreeRequired', 'You must agree to the payout terms and confirm the bank details.'));
      return;
    }

    setSubmitting(true);
    try {
      const result = await updateDetails.mutateAsync({
        account_holder_name: rawHolder,
        iban: rawIban,
        bank_name: rawBank,
        agree_to_terms: true,
      });
      onSuccess?.(result);
    } catch (err) {
      const msg = err.response?.data?.message || (err.response ? t('w05.error.save', 'Saving failed. Your entries are still in this form. Please try again.') : t('w05.error.network', 'No connection. Check your internet connection and try again.'));
      fail(msg);
      setSubmitting(false);
    }
  };

  return (
    <div className="flex w-full flex-col gap-6">
      {showHeading && (
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Landmark className="size-7" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-navy">
            {t('onboarding.payout.headingTitle', 'Bank & Payout Details')}
          </h1>
          <p className="mt-1.5 max-w-sm text-xs text-muted-foreground">
            {t(
              'onboarding.payout.headingBody',
              'Enter your bank details to receive payouts when customers redeem your Gifts. These will be verified before going live.'
            )}
          </p>
        </div>
      )}

      {payoutData?.verification_status && payoutData.verification_status !== 'missing' && (
        <div className="flex items-center justify-between rounded-xl border border-border bg-card p-3 text-xs">
          <span className="font-medium text-muted-foreground">
            {t('onboarding.payout.verificationStatusLabel', 'Verification status:')}
          </span>
          {payoutData.verification_status === 'verified' ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 font-medium text-emerald-800">
              <CheckCircle2 className="size-3" />
              {t('onboarding.payout.verified', 'Verified')}
            </span>
          ) : payoutData.verification_status === 'rejected' ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 font-medium text-red-700">
              <AlertCircle className="size-3" />
              {t('onboarding.payout.changesRequested', 'Changes requested')}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 font-medium text-amber-800">
              {t('onboarding.payout.pendingVerification', 'Pending admin verification')}
            </span>
          )}
        </div>
      )}

      {/* Critical Blocker #2 — direct project-owner request: when admin
          asks for changes to payout details, this page (which the business
          is force-routed back to — see onboardingRoute.js's own gate on
          `verification_status === 'rejected'`) must clearly show the
          admin's real message, not just a generic "pending" badge. */}
      {payoutData?.verification_status === 'rejected' && payoutData?.details?.admin_note && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">{t('onboarding.payout.adminRequestedChanges', 'Admin requested changes:')}</p>
            <p className="mt-0.5">{payoutData.details.admin_note}</p>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>{error}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-foreground" htmlFor="account_holder_name">
            {t('onboarding.payout.accountHolderLabel', 'Account holder name')} <span className="text-destructive">*</span>
          </label>
          <Input
            id="account_holder_name"
            type="text"
            required
            placeholder={t('onboarding.payout.accountHolderPlaceholder', 'e.g. Bakery De Boer B.V.')}
            value={accountHolderName}
            onChange={(e) => setAccountHolderName(e.target.value)}
            className="h-11 rounded-xl text-base md:text-sm"
          />
          <p className="text-[11px] text-muted-foreground">
            {t('onboarding.payout.accountHolderHint', 'Official name as registered with your bank.')}
          </p>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-foreground" htmlFor="iban">
            {t('w05.payout.iban_label', 'IBAN')} <span className="text-destructive" aria-label={t('w05.common.required', 'Required')}>*</span>
          </label>
          <Input
            id="iban"
            type="text"
            required
            placeholder={t('w05.payout.iban_placeholder', 'e.g. NL00 BANK 0000 0000 00')}
            value={iban}
            onChange={(e) => setIban(formatIbanDisplay(e.target.value))}
            className="h-11 rounded-xl font-mono text-base md:text-sm uppercase tracking-wider placeholder:font-sans placeholder:normal-case placeholder:tracking-normal"
            autoCapitalize="characters"
          />
          <p className="text-[11px] text-muted-foreground">
            {t('w05.payout.iban_help', 'Use your business bank account.')}
          </p>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-foreground" htmlFor="bank_name">
            {t('onboarding.payout.bankNameLabel', 'Bank name')} <span className="text-destructive">*</span>
          </label>
          <Input
            id="bank_name"
            type="text"
            required
            placeholder={t('onboarding.payout.bankNamePlaceholder', 'e.g. ABN AMRO, ING, Rabobank')}
            value={bankName}
            onChange={(e) => setBankName(e.target.value)}
            className="h-11 rounded-xl text-base md:text-sm"
          />
        </div>

        <div className="flex items-start gap-2.5 rounded-2xl border border-primary/20 bg-primary/5 p-3.5 text-xs text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <p>
            {t(
              'onboarding.payout.securityNote',
              'Your payout details will be securely stored and verified by our team. You can always update them later in Business Settings.'
            )}
          </p>
        </div>

        <label className="flex cursor-pointer items-start gap-3 pt-1">
          <Checkbox checked={agree} onCheckedChange={(checked) => setAgree(Boolean(checked))} className="mt-0.5" />
          <span className="text-xs leading-snug text-foreground">
            {t('onboarding.payout.agreeLabel', 'I confirm that these bank details are correct and agree to the payout terms.')}
          </span>
        </label>

        {beforeSubmit}

        <Button
          type="submit"
          disabled={submitting || payoutLoading}
          className="mt-2 h-12 w-full gap-2 rounded-xl text-base sm:text-sm font-bold shadow-md"
        >
          {submitting ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              <span>{submittingLabel ?? t('onboarding.payout.submittingDefault', 'Saving details…')}</span>
            </>
          ) : (
            <>
              <span>{submitLabel ?? t('onboarding.payout.submitDefault', 'Save')}</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </>
          )}
        </Button>
      </form>
    </div>
  );
}
