"use client";

/**
 * Selected · Haarlem 30: create / replace a personal link (shown once), revoke it, and preview a business's invitation.
 */
import { useState } from "react";
import { Copy, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useIssueSelectedLink, useRevokeSelectedLink } from "@/hooks/useSelectedHaarlem";
import { selectedService } from "@/services/selectedService";

const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" }) : "");

export function IssueLinkDialog({ row, defaultDays = 60, maxDays = 180, onClose }) {
  const issue = useIssueSelectedLink();
  const [days, setDays] = useState(String(defaultDays));
  // Replacing a test link proposes a test link again; a real link stays real unless ticked.
  const [isTest, setIsTest] = useState(row?.link?.is_test === true);
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState(false);
  const replacing = !!row?.link && row.link.state !== "none";
  const n = Number(days);
  const daysOk = Number.isInteger(n) && n >= 1 && n <= maxDays;

  const submit = () =>
    issue.mutate(
      { slug: row.slug, days: n, isTest, replace: replacing },
      { onSuccess: (r) => setResult(r) },
    );
  const copy = async () => {
    try { await navigator.clipboard.writeText(result.url); setCopied(true); } catch { setCopied(false); }
  };

  return (
    <Dialog open={!!row} onOpenChange={(o) => !o && onClose()}>
      <DialogContent data-testid="selected-issue-dialog">
        <DialogHeader>
          <DialogTitle>{result ? "Personal link ready" : replacing ? "Replace the link?" : "Create a personal link"}</DialogTitle>
          <DialogDescription>
            {result
              ? "Copy the link now and send it through a private channel. It is shown only once; LocalGifts stores only a fingerprint of it."
              : replacing
                ? "The current link stops working immediately. Use this when the link was lost or sent to the wrong person."
                : "The business opens its invitation with this link, without an account."}
          </DialogDescription>
        </DialogHeader>

        <p className="text-sm font-medium text-charcoal">{row?.name}</p>

        {result ? (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Input readOnly value={result.url} onFocus={(e) => e.target.select()} data-testid="selected-issued-url" className="font-mono text-xs" />
              <Button type="button" variant="outline" onClick={copy} data-testid="selected-copy">
                {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
            <p className="text-xs text-muted-fg">Valid until {fmtDate(result.expires_at)}{result.is_test ? " · test link" : ""}</p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="selected-days">Valid for (days)</Label>
              <Input id="selected-days" type="number" min={1} max={maxDays} value={days} onChange={(e) => setDays(e.target.value)} className="w-28" data-testid="selected-days" />
              {!daysOk && <p className="text-xs text-red-600">Between 1 and {maxDays} days.</p>}
            </div>
            <div className="flex items-start gap-2.5">
              <Checkbox id="selected-test" checked={isTest} onCheckedChange={(v) => setIsTest(v === true)} data-testid="selected-test" />
              <Label htmlFor="selected-test" className="text-sm font-normal leading-snug">
                Test link (marked as test in replies and notices; removed with &ldquo;Delete test data&rdquo;)
              </Label>
            </div>
          </div>
        )}

        {issue.isError && <p role="alert" className="text-sm text-red-600">The link could not be created. Nothing was changed.</p>}

        <DialogFooter>
          {result ? (
            <Button onClick={onClose} data-testid="selected-done">Done</Button>
          ) : (
            <>
              <Button variant="outline" onClick={onClose} disabled={issue.isPending}>Cancel</Button>
              <Button onClick={submit} disabled={issue.isPending || !daysOk} data-testid="selected-issue-confirm">
                {issue.isPending ? "Creating…" : replacing ? "Yes, replace the link" : "Create link"}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RevokeLinkDialog({ row, onClose }) {
  const revoke = useRevokeSelectedLink();
  return (
    <Dialog open={!!row} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Revoke the link?</DialogTitle>
          <DialogDescription>The link stops working immediately. Replies already received stay saved.</DialogDescription>
        </DialogHeader>
        <p className="text-sm font-medium text-charcoal">{row?.name}</p>
        {revoke.isError && <p role="alert" className="text-sm text-red-600">The link could not be revoked.</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={revoke.isPending}>Cancel</Button>
          <Button variant="destructive" onClick={() => revoke.mutate(row.link.id, { onSuccess: onClose })} disabled={revoke.isPending} data-testid="selected-revoke-confirm">
            {revoke.isPending ? "Revoking…" : "Yes, revoke"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Opens the invitation (or, with offer, the personal offer page with the saved level) as the business sees it, with sending switched off, on the LocalGifts app address through a signed link that
 * expires after 15 minutes. No personal link is created or changed.
 */
export async function openPreview(slug, { offer = false } = {}) {
  const win = window.open("", "_blank");
  if (!win) return false;
  try {
    const { url } = await selectedService.preview(slug, { offer });
    win.opener = null;
    win.location.href = url;
    return true;
  } catch {
    win.close();
    return false;
  }
}
