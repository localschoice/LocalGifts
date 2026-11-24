"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import {
  useApproveDeletionRequest,
  useRejectDeletionRequest,
} from "@/hooks/useDeletionRequests";
import { formatDate } from "@/utils";

const STATUS_STYLE = {
  pending:  "bg-yellow-50 text-yellow-700 border-yellow-200",
  approved: "bg-green-50  text-green-700  border-green-200",
  rejected: "bg-red-50    text-red-600    border-red-200",
};

const STATUS_LABEL = {
  pending:  "Pending",
  approved: "Approved",
  rejected: "Rejected",
};

function Row({ label, value }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 border-b border-border last:border-0">
      <span className="shrink-0 text-xs text-muted-fg">{label}</span>
      <span className="text-xs text-right font-medium text-charcoal wrap-break-word">{value ?? "—"}</span>
    </div>
  );
}

export default function DeletionRequestDetailSheet({ request, open, onOpenChange }) {
  const isDesktop = useMediaQuery("(min-width: 640px)");
  const approve = useApproveDeletionRequest();
  const reject  = useRejectDeletionRequest();

  const [approveConfirmOpen, setApproveConfirmOpen] = useState(false);
  const [rejectConfirmOpen,  setRejectConfirmOpen]  = useState(false);
  const [rejectReason,       setRejectReason]       = useState("");
  const [actionError,        setActionError]        = useState("");

  const openApproveConfirm = () => { setActionError(""); setApproveConfirmOpen(true); };
  const openRejectConfirm  = () => { setActionError(""); setRejectReason(""); setRejectConfirmOpen(true); };

  const isLocation = request?.kind === "location";

  const handleApprove = async () => {
    if (!request) return;
    try {
      await approve.mutateAsync({ id: request.id, kind: request.kind });
      setApproveConfirmOpen(false);
      onOpenChange(false);
    } catch (err) {
      setActionError(err.message ?? "Failed to approve this request.");
    }
  };

  const handleReject = async () => {
    if (!request) return;
    try {
      await reject.mutateAsync({ id: request.id, reason: rejectReason, kind: request.kind });
      setRejectConfirmOpen(false);
      onOpenChange(false);
    } catch (err) {
      setActionError(err.message ?? "Failed to reject this request.");
    }
  };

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
          <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-popover px-6 py-4">
            <SheetTitle>Deletion Request</SheetTitle>
            <button
              onClick={() => onOpenChange(false)}
              className="rounded-md p-1 text-muted-fg hover:bg-surface-muted hover:text-charcoal transition-colors cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 pb-8">
            {request ? (
              <div className="mt-4 space-y-6">
                <span className={`inline-flex w-fit items-center rounded-full border px-2.5 py-1 text-xs font-medium capitalize ${STATUS_STYLE[request.status] ?? "bg-muted text-muted-fg border-border"}`}>
                  {STATUS_LABEL[request.status] ?? request.status}
                </span>

                {isLocation ? (
                  <div>
                    <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-fg">Location</p>
                    <Row label="Location" value={request.location_name} />
                    <Row label="Partner"  value={request.partner_name} />
                    <Row label="Email"    value={request.partner_email} />
                  </div>
                ) : (
                  <div>
                    <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-fg">Customer</p>
                    <Row label="Name"  value={request.customer_name} />
                    <Row label="Email" value={request.customer_email} />
                  </div>
                )}

                <div>
                  <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-fg">Request</p>
                  <Row label="Requested at" value={formatDate(request.requested_at)} />
                  <Row label="Resolved at"  value={request.resolved_at ? formatDate(request.resolved_at) : null} />
                </div>

                {request.reason && (
                  <div>
                    <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-fg">Customer's reason</p>
                    <p className="rounded-lg border border-border bg-surface-muted p-4 text-sm text-charcoal leading-relaxed whitespace-pre-wrap">
                      {request.reason}
                    </p>
                  </div>
                )}

                {request.decision_note && (
                  <div>
                    <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-fg">Admin's note</p>
                    <p className="rounded-lg border border-border bg-surface-muted p-4 text-sm text-charcoal leading-relaxed whitespace-pre-wrap">
                      {request.decision_note}
                    </p>
                  </div>
                )}

                {request.status === "pending" && (
                  <div className="flex items-center gap-2 pt-2">
                    <Button
                      variant="outline"
                      className="flex-1 cursor-pointer"
                      onClick={openApproveConfirm}
                    >
                      Approve
                    </Button>
                    <Button
                      variant="destructive"
                      className="flex-1 cursor-pointer"
                      onClick={openRejectConfirm}
                    >
                      Reject
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <p className="mt-6 text-sm text-muted-fg">No request selected.</p>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {/* Approve confirmation */}
      <Dialog
        open={approveConfirmOpen}
        onOpenChange={(v) => { if (!approve.isPending) setApproveConfirmOpen(v); }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{isLocation ? "Approve location removal?" : "Approve account deletion?"}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-fg">
            {isLocation ? (
              <>
                This will permanently delete <span className="font-medium text-charcoal">{request?.location_name}</span> and
                all of its data — offers, benefits, and order history. This cannot be undone.
              </>
            ) : (
              <>
                This will revoke <span className="font-medium text-charcoal">{request?.customer_name}</span>'s active pass,
                anonymize their profile, and permanently lock them out of their account. This cannot be undone.
              </>
            )}
          </p>
          {actionError && <p className="text-sm text-destructive">{actionError}</p>}
          <div className="flex justify-end gap-2 mt-2">
            <Button variant="outline" size="sm" onClick={() => setApproveConfirmOpen(false)} disabled={approve.isPending} className="cursor-pointer">
              Cancel
            </Button>
            <Button size="sm" variant="destructive" onClick={handleApprove} disabled={approve.isPending} className="cursor-pointer">
              {approve.isPending ? "Approving…" : "Approve"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Reject confirmation */}
      <Dialog
        open={rejectConfirmOpen}
        onOpenChange={(v) => { if (!reject.isPending) setRejectConfirmOpen(v); }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Reject deletion request?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-fg">
            {isLocation ? "The vendor" : "The customer"} will be notified by email. Optionally explain why the request was rejected:
          </p>
          <textarea
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Reason (optional)"
            rows={3}
            className="w-full rounded-lg border border-border bg-input/50 px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30"
          />
          {actionError && <p className="text-sm text-destructive">{actionError}</p>}
          <div className="flex justify-end gap-2 mt-2">
            <Button variant="outline" size="sm" onClick={() => setRejectConfirmOpen(false)} disabled={reject.isPending} className="cursor-pointer">
              Cancel
            </Button>
            <Button size="sm" variant="destructive" onClick={handleReject} disabled={reject.isPending} className="cursor-pointer">
              {reject.isPending ? "Rejecting…" : "Reject"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
