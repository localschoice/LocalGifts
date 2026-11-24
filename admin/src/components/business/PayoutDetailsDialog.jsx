"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { payoutDetailsSchema } from "@/lib/validations/payout";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";

function Field({ label, error, children }) {
  return (
    <div className="space-y-1.5">
      {label && <Label>{label}</Label>}
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

/**
 * Add/edit payout bank details. Editing existing details (isEdit) requires
 * an extra confirm step before submitting — changing bank details resets
 * Admin verification and always records a fresh terms agreement, so the
 * vendor should explicitly acknowledge that before it happens.
 */
export default function PayoutDetailsDialog({ open, onOpenChange, details, termsText, payoutDay, onSubmit, isSubmitting, error }) {
  const isEdit = !!details;
  const [step, setStep] = useState("form"); // 'form' | 'confirm'

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(payoutDetailsSchema),
    defaultValues: {
      account_holder_name: "",
      iban: "",
      bank_name: "",
      agree_to_terms: false,
    },
  });

  useEffect(() => {
    if (!open) return;
    setStep("form");
    reset({
      account_holder_name: details?.account_holder_name ?? "",
      iban: details?.iban ?? "",
      bank_name: details?.bank_name ?? "",
      agree_to_terms: false,
    });
  }, [open, details, reset]);

  const agreeToTerms = watch("agree_to_terms");
  const [pendingData, setPendingData] = useState(null);

  const handleFormSubmit = (data) => {
    if (isEdit) {
      setPendingData(data);
      setStep("confirm");
    } else {
      onSubmit(data);
    }
  };

  const handleConfirm = () => {
    if (pendingData) onSubmit(pendingData);
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!isSubmitting) onOpenChange(v); }}>
      <DialogContent className="sm:max-w-md">
        {step === "confirm" ? (
          <>
            <DialogHeader>
              <DialogTitle>Confirm bank details change</DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-fg">
              Changing your bank details resets verification — LC Admin will need to re-check them before your next
              payout — and records a new agreement to the payout terms below.
            </p>
            <div className="rounded-lg border border-border bg-surface-muted p-3 text-xs text-muted-fg">{termsText}</div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button variant="outline" size="sm" className="cursor-pointer" onClick={() => setStep("form")} disabled={isSubmitting}>
                Back
              </Button>
              <Button size="sm" className="cursor-pointer bg-gold text-black hover:bg-gold-hover" onClick={handleConfirm} disabled={isSubmitting}>
                {isSubmitting ? <><Loader2 size={13} className="animate-spin" /> Saving…</> : "Confirm & save"}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{isEdit ? "Edit payout details" : "Add payout details"}</DialogTitle>
            </DialogHeader>

            <form id="payout-details-form" onSubmit={handleSubmit(handleFormSubmit)} noValidate className="space-y-4">
              <Field label="Account holder name" error={errors.account_holder_name?.message}>
                <Input placeholder="Full legal name on the account" {...register("account_holder_name")} />
              </Field>
              <Field label="IBAN" error={errors.iban?.message}>
                <Input placeholder="NL91 ABNA 0417 1643 00" {...register("iban")} />
              </Field>
              <Field label="Bank name" error={errors.bank_name?.message}>
                <Input placeholder="ABN AMRO" {...register("bank_name")} />
              </Field>

              <div className="rounded-lg border border-border bg-surface-muted p-3 text-xs text-muted-fg">{termsText}</div>

              <label className="flex cursor-pointer items-start gap-2.5">
                <Checkbox
                  className="mt-0.5"
                  checked={agreeToTerms === true}
                  onCheckedChange={(checked) => setValue("agree_to_terms", checked === true, { shouldValidate: true })}
                />
                <span className="text-sm text-charcoal">
                  I agree to the payout terms{payoutDay ? ` — paid out every ${payoutDay}` : ""}.
                </span>
              </label>
              {errors.agree_to_terms && <p className="text-xs text-destructive">{errors.agree_to_terms.message}</p>}

              {error && (
                <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                  {error}
                </p>
              )}
            </form>

            <DialogFooter>
              <Button variant="outline" size="sm" className="cursor-pointer" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
                Cancel
              </Button>
              <Button
                type="submit"
                form="payout-details-form"
                size="sm"
                className="cursor-pointer bg-gold text-black hover:bg-gold-hover"
                disabled={isSubmitting}
              >
                {isEdit ? "Continue" : (isSubmitting ? <><Loader2 size={13} className="animate-spin" /> Saving…</> : "Save details")}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
