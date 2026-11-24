"use client";

import { useEffect, useState } from "react";
import { useSelectedLocationStore } from "@/store/useSelectedLocationStore";
import {
  useBusinessSettings,
  useUpdateBusinessSettings,
  useDeactivateLocation,
  useReactivateLocation,
  useRequestLocationDeletion,
  useBusinessSession,
  usePayoutDetails,
  usePayoutSummary,
  useUpdatePayoutDetails,
} from "@/hooks/useBusiness";
import PageHeader from "@/components/admin/PageHeader";
import PayoutDetailsDialog from "@/components/business/PayoutDetailsDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const VERIFICATION_STYLES = {
  missing: "border-border bg-surface-muted text-muted-fg",
  pending_review: "border-warning/30 bg-warning/10 text-warning",
  verified: "border-success/30 bg-success/10 text-success",
};
const VERIFICATION_LABELS = {
  missing: "Missing",
  pending_review: "Pending review",
  verified: "Verified",
};

function maskIban(iban) {
  if (!iban) return "";
  const tail = iban.slice(-4);
  return `${iban.slice(0, 4)} •••• •••• ${tail}`;
}

// The only timezones LC currently operates in — a free-text field would
// invite typos that silently break anything built on this later, so this
// stays a closed list until multi-region support is actually needed.
const TIMEZONES = ["Europe/Amsterdam", "Europe/Brussels", "Europe/Berlin", "Europe/Paris", "Europe/London"];

export default function BusinessSettingsPage() {
  const selectedLocationId = useSelectedLocationStore((s) => s.selectedLocationId);
  const { data: settings, isLoading } = useBusinessSettings(selectedLocationId);
  const updateSettings = useUpdateBusinessSettings();
  const deactivate = useDeactivateLocation();
  const reactivate = useReactivateLocation();
  const requestDeletion = useRequestLocationDeletion();
  const { data: session } = useBusinessSession();
  const { data: payoutData } = usePayoutDetails();
  const { data: payoutSummary } = usePayoutSummary();
  const updatePayoutDetails = useUpdatePayoutDetails();
  const isOwner = session?.role === "owner";

  const [payoutDialogOpen, setPayoutDialogOpen] = useState(false);
  const [payoutError, setPayoutError] = useState("");

  const handlePayoutSubmit = async (data) => {
    setPayoutError("");
    try {
      await updatePayoutDetails.mutateAsync(data);
      setPayoutDialogOpen(false);
    } catch (err) {
      setPayoutError(err.message ?? "Failed to save payout details.");
    }
  };

  const [email, setEmail] = useState("");
  const [timezone, setTimezone] = useState("Europe/Amsterdam");
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState(false);

  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [deactivateError, setDeactivateError] = useState("");

  const [removalOpen, setRemovalOpen] = useState(false);
  const [removalPassword, setRemovalPassword] = useState("");
  const [removalReason, setRemovalReason] = useState("");
  const [removalError, setRemovalError] = useState("");
  const [removalSubmitted, setRemovalSubmitted] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setEmail(settings.email ?? "");
    setTimezone(settings.timezone ?? "Europe/Amsterdam");
  }, [settings]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaveError("");
    setSaved(false);
    try {
      await updateSettings.mutateAsync({ locationId: selectedLocationId, data: { timezone } });
      setSaved(true);
    } catch (err) {
      setSaveError(err.message ?? "Failed to save changes.");
    }
  };

  const handleDeactivateToggle = async () => {
    setDeactivateError("");
    try {
      if (settings?.active) {
        await deactivate.mutateAsync({ locationId: selectedLocationId });
      } else {
        await reactivate.mutateAsync({ locationId: selectedLocationId });
      }
      setDeactivateOpen(false);
    } catch (err) {
      setDeactivateError(err.message ?? "Failed to update location status.");
    }
  };

  const openRemoval = () => {
    setRemovalPassword("");
    setRemovalReason("");
    setRemovalError("");
    setRemovalSubmitted(false);
    setRemovalOpen(true);
  };

  const handleRequestRemoval = async (e) => {
    e.preventDefault();
    setRemovalError("");
    try {
      await requestDeletion.mutateAsync({
        locationId: selectedLocationId,
        data: { password: removalPassword, reason: removalReason },
      });
      setRemovalSubmitted(true);
    } catch (err) {
      setRemovalError(err.message ?? "Failed to submit removal request.");
    }
  };

  const hasActiveOrders = (settings?.active_orders_count ?? 0) > 0;

  if (!selectedLocationId) {
    return (
      <>
        <PageHeader title="Settings" description="Account and module access" />
        <p className="p-6 text-sm text-muted-fg">Select a location from the sidebar to view its settings.</p>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Settings" description="Account and module access" />

      <div className="grid grid-cols-1 gap-6 p-6 lg:grid-cols-3">
        <form onSubmit={handleSave} className="rounded-lg border border-border bg-surface p-6 lg:col-span-2">
          <div className="mb-6 border-b border-border pb-3">
            <h2 className="text-sm font-semibold text-charcoal">Account</h2>
          </div>

          {isLoading ? (
            <div className="space-y-4">
              <div className="h-9 w-full animate-pulse rounded bg-surface-muted" />
              <div className="h-9 w-full animate-pulse rounded bg-surface-muted" />
            </div>
          ) : (
            <div className="space-y-5">
              <div className="space-y-1.5">
                <Label htmlFor="settings-email">Business email</Label>
                <Input id="settings-email" type="email" value={email} disabled readOnly />
                <p className="text-xs text-muted-fg">This is the email you sign in with — contact support to change it.</p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="settings-timezone">Timezone</Label>
                <Select value={timezone} onValueChange={setTimezone}>
                  <SelectTrigger id="settings-timezone" className="w-full cursor-pointer">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TIMEZONES.map((tz) => (
                      <SelectItem key={tz} value={tz}>{tz}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center justify-between border-t border-border pt-5">
                <div>
                  <p className="text-sm font-medium text-charcoal">Order module</p>
                  <p className="text-xs text-muted-fg">
                    {settings?.order_module_enabled ? "Orders and Fulfilment are enabled" : "Orders and Fulfilment are not set up yet"}
                  </p>
                </div>
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium ${
                    settings?.order_module_enabled
                      ? "border-success/30 bg-success/10 text-success"
                      : "border-border bg-surface-muted text-muted-fg"
                  }`}
                >
                  {settings?.order_module_enabled ? "Enabled" : "Disabled"}
                </span>
              </div>

              {saveError && <p className="text-sm text-destructive">{saveError}</p>}
              {saved && !saveError && <p className="text-sm text-success">Changes saved.</p>}

              <div className="flex justify-end pt-2">
                <Button type="submit" disabled={updateSettings.isPending} className="cursor-pointer bg-gold text-black hover:bg-gold-hover">
                  {updateSettings.isPending ? "Saving…" : "Save changes"}
                </Button>
              </div>
            </div>
          )}
        </form>

        <div className="rounded-lg border border-border bg-surface lg:col-span-3">
          <div className="flex items-center justify-between border-b border-border p-4">
            <div>
              <h2 className="text-sm font-semibold text-charcoal">Payout details</h2>
              <p className="text-xs text-muted-fg">Bank account LC Admin pays your manual payouts to</p>
            </div>
            {isOwner && (
              <Button variant="outline" size="sm" className="cursor-pointer" onClick={() => setPayoutDialogOpen(true)}>
                {payoutData?.details ? "Edit" : "Add details"}
              </Button>
            )}
          </div>
          <div className="p-4">
            {payoutData?.details ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-charcoal">{payoutData.details.account_holder_name}</p>
                  <p className="text-xs text-muted-fg">{maskIban(payoutData.details.iban)} · {payoutData.details.bank_name}</p>
                </div>
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium ${
                    VERIFICATION_STYLES[payoutData.verification_status] ?? VERIFICATION_STYLES.missing
                  }`}
                >
                  {VERIFICATION_LABELS[payoutData.verification_status] ?? "Missing"}
                </span>
              </div>
            ) : (
              <p className="text-sm text-muted-fg">
                {isOwner
                  ? "No payout details on file yet — add your bank account so LC Admin can pay you."
                  : "The account Owner hasn&apos;t added payout details yet."}
              </p>
            )}
          </div>
        </div>

        <div className="rounded-lg border border-destructive/30 bg-surface">
          <div className="border-b border-destructive/20 p-4">
            <h2 className="text-sm font-semibold text-destructive">Danger zone</h2>
          </div>

          <div className="divide-y divide-border">
            <div className="flex items-center justify-between gap-3 p-4">
              <div>
                <p className="text-sm font-medium text-charcoal">{settings?.active ? "Deactivate Location" : "Reactivate Location"}</p>
                <p className="text-xs text-muted-fg">
                  {settings?.active ? "Temporarily hides the Location and stops new activity" : "Makes the Location visible and active again"}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="shrink-0 cursor-pointer border-destructive/40 text-destructive hover:bg-destructive/10"
                onClick={() => { setDeactivateError(""); setDeactivateOpen(true); }}
                disabled={isLoading}
              >
                {settings?.active ? "Deactivate" : "Reactivate"}
              </Button>
            </div>

            <div className="flex items-center justify-between gap-3 p-4">
              <div>
                <p className="text-sm font-medium text-charcoal">Request removal</p>
                <p className="text-xs text-muted-fg">
                  {hasActiveOrders
                    ? "Resolve your active orders before requesting removal"
                    : "LC Admin review; the Location cannot permanently delete itself"}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="shrink-0 cursor-pointer border-destructive/40 text-destructive hover:bg-destructive/10"
                onClick={openRemoval}
                disabled={isLoading || hasActiveOrders}
              >
                Request
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Payout details add/edit */}
      <PayoutDetailsDialog
        open={payoutDialogOpen}
        onOpenChange={(v) => { setPayoutDialogOpen(v); if (!v) setPayoutError(""); }}
        details={payoutData?.details ?? null}
        termsText={payoutSummary?.terms_text}
        payoutDay={payoutSummary?.payout_day}
        onSubmit={handlePayoutSubmit}
        isSubmitting={updatePayoutDetails.isPending}
        error={payoutError}
      />

      {/* Deactivate/reactivate confirm */}
      <Dialog open={deactivateOpen} onOpenChange={(v) => { if (!deactivate.isPending && !reactivate.isPending) setDeactivateOpen(v); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{settings?.active ? "Deactivate this location?" : "Reactivate this location?"}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-fg">
            {settings?.active
              ? "The location will be hidden from customers and stop accepting new orders until reactivated."
              : "The location will become visible to customers and can accept orders again."}
          </p>
          {deactivateError && <p className="text-sm text-destructive">{deactivateError}</p>}
          <div className="mt-2 flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setDeactivateOpen(false)} disabled={deactivate.isPending || reactivate.isPending} className="cursor-pointer">
              Cancel
            </Button>
            <Button size="sm" variant="destructive" onClick={handleDeactivateToggle} disabled={deactivate.isPending || reactivate.isPending} className="cursor-pointer">
              {deactivate.isPending || reactivate.isPending ? "Saving…" : settings?.active ? "Deactivate" : "Reactivate"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Request removal */}
      <Dialog open={removalOpen} onOpenChange={(v) => { if (!requestDeletion.isPending) setRemovalOpen(v); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Request removal</DialogTitle>
          </DialogHeader>

          {removalSubmitted ? (
            <>
              <p className="text-sm text-muted-fg">
                Your removal request has been submitted for LC Admin review. You'll be notified by email once it's been decided.
              </p>
              <div className="mt-2 flex justify-end">
                <Button size="sm" onClick={() => setRemovalOpen(false)} className="cursor-pointer">
                  Done
                </Button>
              </div>
            </>
          ) : (
            <form onSubmit={handleRequestRemoval} className="space-y-4">
              <p className="text-sm text-muted-fg">
                This sends a request to LC Admin to permanently delete this location and all of its data. Confirm your
                password to continue.
              </p>

              <div className="space-y-1.5">
                <Label htmlFor="removal-password">Password</Label>
                <Input
                  id="removal-password"
                  type="password"
                  value={removalPassword}
                  onChange={(e) => setRemovalPassword(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="removal-reason">Reason</Label>
                <textarea
                  id="removal-reason"
                  value={removalReason}
                  onChange={(e) => setRemovalReason(e.target.value)}
                  placeholder="Why are you requesting removal?"
                  rows={3}
                  required
                  className="w-full rounded-lg border border-border bg-input/50 px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30"
                />
              </div>

              {removalError && <p className="text-sm text-destructive">{removalError}</p>}

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setRemovalOpen(false)} disabled={requestDeletion.isPending} className="cursor-pointer">
                  Cancel
                </Button>
                <Button type="submit" size="sm" variant="destructive" disabled={requestDeletion.isPending} className="cursor-pointer">
                  {requestDeletion.isPending ? "Submitting…" : "Submit request"}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
