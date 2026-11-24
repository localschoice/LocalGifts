"use client";

import { useEffect, useState } from "react";
import { X, CheckCircle } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useMarkInquiryRead, useUpdateInquiryStatus } from "@/hooks/useInquiries";
import { useCreatePartner } from "@/hooks/usePartners";
import { formatDate } from "@/utils";

function Row({ label, value }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 border-b border-border last:border-0">
      <span className="shrink-0 text-xs text-muted-fg">{label}</span>
      <span className="text-xs text-right font-medium text-charcoal wrap-break-word">{value ?? "—"}</span>
    </div>
  );
}

function StatusBadge({ status }) {
  if (!status || status === "pending") return null;
  const styles = status === "approved"
    ? "bg-success/10 text-success border-success/20"
    : "bg-destructive/10 text-destructive border-destructive/20";
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium capitalize ${styles}`}>
      {status}
    </span>
  );
}

export default function InquiryDetailSheet({ inquiry, open, onOpenChange }) {
  const isDesktop = useMediaQuery("(min-width: 640px)");
  const markRead = useMarkInquiryRead();
  const updateStatus = useUpdateInquiryStatus();
  const createPartner = useCreatePartner();

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState(null); // "approved" | "declined"
  const [approveError, setApproveError] = useState("");
  const [createdPartner, setCreatedPartner] = useState(null);

  // Mark as read automatically when opened, if not already
  useEffect(() => {
    if (open && inquiry && !inquiry.read) {
      markRead.mutate(inquiry.id);
    }
  }, [open, inquiry?.id, inquiry?.read]);

  // Reset state when sheet closes
  useEffect(() => {
    if (!open) {
      setConfirmOpen(false);
      setApproveError("");
      setCreatedPartner(null);
      setPendingAction(null);
    }
  }, [open]);

  const status = inquiry?.status ?? "pending";
  const isActioned = status === "approved" || status === "declined";

  const handleActionClick = (action) => {
    setApproveError("");
    setCreatedPartner(null);
    setPendingAction(action);
    setConfirmOpen(true);
  };

  const handleConfirm = async () => {
    setApproveError("");
    try {
      if (pendingAction === "approved") {
        const result = await createPartner.mutateAsync({
          name: inquiry.business_name,
          email: inquiry.email,
        });
        setCreatedPartner(result);
      }
      await updateStatus.mutateAsync({ id: inquiry.id, status: pendingAction });
    } catch (err) {
      setApproveError(err.data?.error ?? err.message ?? "Something went wrong.");
    }
  };

  const handleSuccessDone = () => {
    setConfirmOpen(false);
    onOpenChange(false);
  };

  const isPending = createPartner.isPending || updateStatus.isPending;

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side={isDesktop ? "right" : "bottom"}
          className={isDesktop
            ? "w-full sm:max-w-md flex flex-col overflow-hidden px-0 pt-0"
            : "flex flex-col overflow-hidden px-0 pt-0 max-h-[85dvh] rounded-t-xl"}
          showCloseButton={false}
        >
          {/* Sticky header */}
          <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-popover px-6 py-4">
            <SheetTitle>Inquiry</SheetTitle>
            <button
              onClick={() => onOpenChange(false)}
              className="rounded-md p-1 text-muted-fg hover:bg-surface-muted hover:text-charcoal transition-colors cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 pb-8">
            {inquiry ? (
              <div className="mt-4 space-y-6">
                {/* Badges */}
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium ${
                    inquiry.source === "partner"
                      ? "bg-gold/10 text-gold border-gold/20"
                      : "bg-muted text-muted-fg border-border"
                  }`}>
                    {inquiry.source === "partner" ? "Partner inquiry" : "General inquiry"}
                  </span>
                  <StatusBadge status={status} />
                </div>

                {/* Details */}
                <div>
                  <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-fg">Contact</p>
                  <Row label="Business"   value={inquiry.business_name} />
                  <Row label="Name"       value={inquiry.contact_name} />
                  <Row label="Email"      value={inquiry.email} />
                  <Row label="Phone"      value={inquiry.phone} />
                  <Row label="Type"       value={inquiry.business_type} />
                  <Row label="Submitted"  value={formatDate(inquiry.created_at)} />
                </div>

                {/* Message */}
                <div>
                  <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-fg">Message</p>
                  <p className="rounded-lg border border-border bg-surface-muted p-4 text-sm text-charcoal leading-relaxed whitespace-pre-wrap">
                    {inquiry.message}
                  </p>
                </div>

                {/* Actions */}
                <div className="flex gap-2 pt-2">
                  <Button
                    className="flex-1 bg-gold text-black hover:bg-gold-hover cursor-pointer disabled:opacity-50"
                    onClick={() => handleActionClick("approved")}
                    disabled={isActioned}
                    title={status === "approved" ? "Already approved" : undefined}
                  >
                    Approve
                  </Button>
                  <Button
                    variant="outline"
                    className="flex-1 cursor-pointer disabled:opacity-50"
                    onClick={() => handleActionClick("declined")}
                    disabled={isActioned}
                    title={status === "declined" ? "Already declined" : undefined}
                  >
                    Decline
                  </Button>
                </div>
              </div>
            ) : (
              <p className="mt-6 text-sm text-muted-fg">No inquiry selected.</p>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {/* Confirmation / success dialog */}
      <Dialog open={confirmOpen} onOpenChange={(v) => { if (!isPending) setConfirmOpen(v); }}>
        <DialogContent className="sm:max-w-sm">
          {/* Success state — only shown after approve */}
          {pendingAction === "approved" && createdPartner ? (
            <div className="flex flex-col items-center gap-4 py-2 text-center">
              <CheckCircle size={40} className="text-success" />
              <div>
                <p className="text-base font-semibold text-charcoal">Partner created</p>
                <p className="mt-1 text-sm text-muted-fg">
                  <span className="font-medium text-charcoal">{inquiry?.business_name}</span> has been added as a partner.
                  Login credentials have been sent to{" "}
                  <span className="font-medium text-charcoal">{inquiry?.email}</span>.
                </p>
              </div>
              <Button
                className="w-full bg-gold text-black hover:bg-gold-hover cursor-pointer"
                onClick={handleSuccessDone}
              >
                Done
              </Button>
            </div>
          ) : pendingAction === "declined" && !approveError && updateStatus.isSuccess ? (
            /* Success state for decline */
            <div className="flex flex-col items-center gap-4 py-2 text-center">
              <div className="rounded-full bg-surface-muted p-3">
                <X size={24} className="text-muted-fg" />
              </div>
              <div>
                <p className="text-base font-semibold text-charcoal">Inquiry declined</p>
                <p className="mt-1 text-sm text-muted-fg">
                  The inquiry from <span className="font-medium text-charcoal">{inquiry?.business_name}</span> has been marked as declined.
                </p>
              </div>
              <Button
                className="w-full bg-gold text-black hover:bg-gold-hover cursor-pointer"
                onClick={handleSuccessDone}
              >
                Done
              </Button>
            </div>
          ) : (
            /* Confirm state */
            <>
              <DialogHeader>
                <DialogTitle>
                  {pendingAction === "approved" ? "Create partner account?" : "Decline inquiry?"}
                </DialogTitle>
              </DialogHeader>
              <p className="text-sm text-muted-fg">
                {pendingAction === "approved"
                  ? <>This will create a partner account for{" "}<span className="font-medium text-charcoal">{inquiry?.business_name}</span> using{" "}<span className="font-medium text-charcoal">{inquiry?.email}</span>.</>
                  : <>Are you sure you want to decline the inquiry from{" "}<span className="font-medium text-charcoal">{inquiry?.business_name}</span>?</>
                }
              </p>

              {approveError && (
                <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                  {approveError}
                </p>
              )}

              <div className="flex gap-2 pt-1">
                <Button
                  variant="outline"
                  className="flex-1 cursor-pointer"
                  disabled={isPending}
                  onClick={() => setConfirmOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  className={`flex-1 cursor-pointer ${pendingAction === "approved" ? "bg-gold text-black hover:bg-gold-hover" : ""}`}
                  variant={pendingAction === "declined" ? "destructive" : "default"}
                  disabled={isPending}
                  onClick={handleConfirm}
                >
                  {isPending ? (
                    <span className="flex items-center gap-2">
                      <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current/30 border-t-current" />
                      {pendingAction === "approved" ? "Creating…" : "Declining…"}
                    </span>
                  ) : (
                    pendingAction === "approved" ? "Confirm" : "Decline"
                  )}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
