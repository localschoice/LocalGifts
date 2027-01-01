"use client";

/** Selected follow-up: "Check and send". Shows exactly what goes out and sends once, with the business's current personal link. */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useSendSelectedFollowUp } from "@/hooks/useSelectedHaarlem";
import { followUpError } from "../mail/mailErrors";

export function FollowUpSendDialog({ slug, link, values, onClose, onSent }) {
  const send = useSendSelectedFollowUp();
  const [result, setResult] = useState(null);
  const submit = () => send.mutate(
    { slug, mailVersion: link.mail_version, ...values },
    { onSuccess: (r) => { setResult(r.outcome); if (r.outcome === "sent") onSent?.(); } },
  );

  return (
    <Dialog open onOpenChange={(o) => !o && !send.isPending && onClose()}>
      <DialogContent data-testid="followup-send-dialog">
        <DialogHeader>
          <DialogTitle>Check and send follow-up</DialogTitle>
          <DialogDescription>This email repeats the same personal link. The link and its end date do not change.</DialogDescription>
        </DialogHeader>

        {result === "sent" && (
          <p role="status" className="rounded-md border border-success/30 bg-success/10 p-3 text-sm text-success" data-testid="followup-send-sent">
            Sent.
          </p>
        )}
        {result === "unknown" && (
          <p role="status" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800" data-testid="followup-send-unknown">
            No clear answer from the mail service. Do not send again yet: a manager checks the Resend log and records whether it was sent.
          </p>
        )}

        {!result && (
          <>
            <dl className="space-y-2 text-sm">
              <div><dt className="text-xs text-muted-fg">Send to</dt><dd className="font-medium text-charcoal" data-testid="followup-send-to">{values.to}</dd></div>
              <div><dt className="text-xs text-muted-fg">Subject</dt><dd className="text-charcoal">{values.subject}</dd></div>
              <div><dt className="text-xs text-muted-fg">Personal link</dt><dd className="text-charcoal"><span>Same link as invitation version</span> {link.mail_version}{link.is_test ? <> (<span>test</span>)</> : null}</dd></div>
            </dl>
            {send.isError && <p role="alert" className="text-sm text-red-600" data-testid="followup-send-error">{followUpError(send.error)}</p>}
          </>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={send.isPending}>{result ? "Close" : "Cancel"}</Button>
          {!result && (
            <Button onClick={submit} disabled={send.isPending} data-testid="followup-send-confirm">
              {send.isPending ? "Sending…" : "Send now"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
