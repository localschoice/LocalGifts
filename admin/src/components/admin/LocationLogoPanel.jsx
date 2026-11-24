"use client";

/**
 * #3 (client 24 Nov 2026): one business's Store Page logo in Admin. Shows the live and the pending logo; Admin approves or rejects the
 * pending upload (a reason is required to reject), or sets / replaces / removes the live logo directly (override).
 */
import { useEffect, useState } from "react";
import { Check, Loader2, Trash2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { logoService } from "@/services/logoService";

const STATUS = { none: "No logo", pending: "Waiting for review", approved: "Approved", rejected: "Rejected" };

function Tile({ url, label, testId }) {
  return (
    <figure className="flex w-32 flex-col items-center gap-1.5" data-testid={testId}>
      <span className="flex size-32 items-center justify-center overflow-hidden rounded-xl border bg-white p-2">
        {/* eslint-disable-next-line @next/next/no-img-element -- uploaded logo */}
        <img src={url} alt="" className="max-h-full max-w-full object-contain" />
      </span>
      <figcaption className="text-xs font-medium text-muted-foreground">{label}</figcaption>
    </figure>
  );
}

export default function LocationLogoPanel({ locationId, compact = false, onChanged }) {
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    let alive = true;
    logoService.get(locationId).then((d) => { if (alive) { setState(d); setError(null); } }).catch((e) => { if (alive) setError(e.message || "Could not load the logo."); });
    return () => { alive = false; };
  }, [locationId]);

  async function run(kind, fn) {
    setBusy(kind); setError(null);
    try { const next = await fn(); setState(next); setRejecting(false); setNote(""); onChanged?.(next); } catch (e) { setError(e.message || "Something went wrong."); } finally { setBusy(null); }
  }

  if (!state && !error) return <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading logo…</div>;
  const s = state ?? { status: "none" };

  return (
    <div className={compact ? "space-y-3" : "space-y-4 rounded-xl border p-4"} data-testid="admin-logo-panel" data-status={s.status}>
      {!compact && (
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-base font-semibold">Store Page logo</h3>
          <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium" data-testid="admin-logo-status">{STATUS[s.status] ?? s.status}</span>
        </div>
      )}
      {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{error}</p>}
      <div className="flex flex-wrap gap-6">
        {s.logo_url ? <Tile url={s.logo_url} label="Live on the Store Page" testId="admin-logo-live" /> : <p className="text-sm text-muted-foreground">No live logo.</p>}
        {s.pending_url && <Tile url={s.pending_url} label="Uploaded by the business" testId="admin-logo-pending" />}
      </div>
      {s.status === "rejected" && s.review_note && <p className="text-sm text-muted-foreground">Last rejection: {s.review_note}</p>}

      {s.pending_url && !rejecting && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => run("approve", () => logoService.review(locationId, "approve"))} disabled={!!busy} data-testid="admin-logo-approve">
            {busy === "approve" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Approve
          </Button>
          <Button size="sm" variant="outline" onClick={() => setRejecting(true)} disabled={!!busy} data-testid="admin-logo-reject">
            <X className="size-4" /> Reject
          </Button>
        </div>
      )}
      {rejecting && (
        <div className="space-y-2">
          <label className="text-sm font-medium" htmlFor={`logo-reject-${locationId}`}>Reason (shown to the business, required)</label>
          <Textarea id={`logo-reject-${locationId}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} data-testid="admin-logo-reject-note" />
          <div className="flex gap-2">
            <Button size="sm" variant="destructive" disabled={!note.trim() || !!busy} onClick={() => run("reject", () => logoService.review(locationId, "reject", note.trim()))} data-testid="admin-logo-reject-send">
              {busy === "reject" && <Loader2 className="size-4 animate-spin" />} Send rejection
            </Button>
            <Button size="sm" variant="ghost" onClick={() => { setRejecting(false); setNote(""); }}>Cancel</Button>
          </div>
        </div>
      )}

      {!compact && (
        <div className="flex flex-wrap items-center gap-2 border-t pt-3">
          <label className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-sm font-medium hover:bg-muted ${busy ? "pointer-events-none opacity-60" : ""}`}>
            {busy === "upload" ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
            {s.logo_url ? "Replace logo (override)" : "Set logo (override)"}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" data-testid="admin-logo-upload"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) run("upload", () => logoService.upload(locationId, f)); }} />
          </label>
          {s.logo_url && (
            <Button size="sm" variant="ghost" className="text-destructive" disabled={!!busy}
              onClick={() => { if (window.confirm("Remove the logo from this Store Page?")) run("remove", () => logoService.remove(locationId)); }} data-testid="admin-logo-remove">
              <Trash2 className="size-4" /> Remove
            </Button>
          )}
          <p className="w-full text-xs text-muted-foreground">An Admin upload goes live immediately and replaces any logo waiting for review.</p>
        </div>
      )}
    </div>
  );
}
