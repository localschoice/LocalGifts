"use client";

/**
 * Selected Mailbeheer: "Check and send". Shows exactly what goes out (recipient, subject, both gifts) for the saved version, asks
 * to confirm replacing a current link, and sends once. The personal link is only activated after the email was accepted.
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useSendSelectedMail } from "@/hooks/useSelectedHaarlem";
import { mailError } from "./mailErrors";

const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" }) : "");

export function MailSendDialog({ mail, onClose }) {
  const send = useSendSelectedMail();
  const [isTest, setIsTest] = useState(false);
  const [replace, setReplace] = useState(false);
  const [result, setResult] = useState(null);
  const v = mail.values;
  const needsReplace = !!mail.active_link;

  const submit = () => send.mutate(
    { slug: mail.slug, version: mail.version, isTest, replace: needsReplace && replace },
    { onSuccess: (r) => setResult(r.outcome) },
  );

  return (
    <Dialog open onOpenChange={(o) => !o && !send.isPending && onClose()}>
      <DialogContent data-testid="mail-send-dialog">
        <DialogHeader>
          <DialogTitle>Check and send</DialogTitle>
          <DialogDescription>This email goes out once, with a new personal link for this business.</DialogDescription>
        </DialogHeader>

        {result === "sent" && (
          <p role="status" className="rounded-md border border-success/30 bg-success/10 p-3 text-sm text-success" data-testid="mail-send-sent">
            Sent. The personal link in this email is now active.
          </p>
        )}
        {result === "unknown" && (
          <p role="status" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800" data-testid="mail-send-unknown">
            No clear answer from the mail service. Do not send again yet: a manager checks the Resend log and records whether it was sent.
          </p>
        )}

        {!result && (
          <>
            <dl className="space-y-2 text-sm">
              <div><dt className="text-xs text-muted-fg">Send to</dt><dd className="font-medium text-charcoal" data-testid="mail-send-to">{v.to}</dd></div>
              <div><dt className="text-xs text-muted-fg">Subject</dt><dd className="text-charcoal">{v.subject}</dd></div>
              <div><dt className="text-xs text-muted-fg">Gift 1</dt><dd className="text-charcoal">{v["proposals.0.gift.name"]}</dd></div>
              <div><dt className="text-xs text-muted-fg">Gift 2</dt><dd className="text-charcoal">{v["proposals.1.gift.name"]}</dd></div>
              <div><dt className="text-xs text-muted-fg">From</dt><dd className="text-charcoal">{v["invitation.sender"]} · <span>replies go to</span> info@localgifts.nl</dd></div>
              <div><dt className="text-xs text-muted-fg">Link valid for</dt><dd className="text-charcoal">{mail.default_days} <span>days</span></dd></div>
            </dl>

            <div className="flex items-start gap-2">
              <Checkbox id="mail-test" checked={isTest} onCheckedChange={(c) => setIsTest(c === true)} data-testid="mail-send-test" />
              <Label htmlFor="mail-test" className="font-normal leading-snug">
                Test email (for our own team inbox). Replies through its link go to the test mailbox and are removed with the test data.
              </Label>
            </div>

            {needsReplace && (
              <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3">
                <Checkbox id="mail-replace" checked={replace} onCheckedChange={(c) => setReplace(c === true)} data-testid="mail-send-replace" />
                <Label htmlFor="mail-replace" className="font-normal leading-snug text-amber-900">
                  <span>This business already has an active link</span> ({mail.active_link.is_test ? <span>test, </span> : null}<span>until</span> {fmtDate(mail.active_link.expires_at)}). <span>Sending stops that link. I understand.</span>
                </Label>
              </div>
            )}

            {send.isError && <p role="alert" className="text-sm text-red-600" data-testid="mail-send-error">{mailError(send.error)}</p>}
          </>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={send.isPending}>{result ? "Close" : "Cancel"}</Button>
          {!result && (
            <Button onClick={submit} disabled={send.isPending || (needsReplace && !replace)} data-testid="mail-send-confirm">
              {send.isPending ? "Sending…" : "Send now"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
