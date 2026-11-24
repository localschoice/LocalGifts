"use client";

import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

/**
 * Wrapped V2 - confirmation for verifying / removing the Together verification of one Gift. Shared by the Together review list and the Give Gift
 * detail. `action` is "verify" | "unverify" | null (closed). Only a LocalGifts Admin can verify; the server refuses non-"Yes" Gifts (its message is shown).
 */
export default function TogetherVerifyDialog({ action, giftTitle, pending, error, onCancel, onConfirm }) {
  const verifying = action === "verify";
  return (
    <Dialog open={!!action} onOpenChange={(open) => { if (!open) onCancel(); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{verifying ? "Verify Together?" : "Remove Together verification?"}</DialogTitle></DialogHeader>
        {giftTitle && <p className="text-sm font-medium text-charcoal">{giftTitle}</p>}
        {verifying ? (
          <p className="text-sm text-muted-fg" data-testid="together-verify-text">
            By verifying you confirm: <strong>I confirmed the purchased Gift really lets the sender take part, without an extra seat, benefit or booking.</strong>{" "}
            After this, buyers can add Together to a Gift Wrapped. Changing the business&apos;s answer or terms later resets the verification.
          </p>
        ) : (
          <p className="text-sm text-muted-fg" data-testid="together-verify-text">
            Buyers will no longer be able to add Together to this Gift until it is verified again. Existing paid Wrapped Gifts keep what they were sold with.
          </p>
        )}
        {error && <p className="text-sm text-destructive" role="alert" data-testid="together-verify-error">{error}</p>}
        <div className="mt-2 flex justify-end gap-2">
          <Button variant="outline" size="sm" className="cursor-pointer" onClick={onCancel}>Cancel</Button>
          <Button size="sm" variant={verifying ? "default" : "destructive"} className="cursor-pointer" disabled={pending} onClick={onConfirm} data-testid="together-verify-confirm">
            {pending && <Loader2 size={13} className="animate-spin" />}
            {verifying ? "Verify Together" : "Remove verification"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
