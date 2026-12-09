"use client";

/**
 * Mollie Connect (8 Dec 2026): a business's own Mollie connection, read-only. Used by the Confirm Go Live checklist
 * (PaidAwaitingActivationPanel, from the review detail's `mollie`) and the partner detail modal (GET /api/admin/partners/:id/mollie,
 * with Refresh = POST .../mollie/sync). The status object is BACKEND/services/mollieConnect.service.js publicView(); never tokens.
 */
import { Loader2, RefreshCw } from "lucide-react";
import { usePartnerMollie, useSyncPartnerMollie } from "@/hooks/usePartners";
import { formatDateTime } from "@/utils";

export const MOLLIE_STATE_LABEL = {
  not_connected: "Not connected",
  needs_data: "Mollie needs more details",
  in_review: "Mollie is reviewing the account",
  setup_incomplete: "iDEAL / Apple Pay not switched on",
  error: "Connection error, reconnect needed",
  ready: "Ready to receive payments",
};

const METHOD_LABEL = { ideal: "iDEAL", applepay: "Apple Pay" };

export function mollieStateLabel(status) {
  if (!status) return "Unknown";
  return MOLLIE_STATE_LABEL[status.state] ?? status.state;
}

function Row({ label, children }) {
  return (
    <div className="flex items-center justify-between gap-3 text-xs">
      <span className="text-muted-fg">{label}</span>
      <span className="min-w-0 truncate text-right font-medium text-charcoal">{children}</span>
    </div>
  );
}

/** The status rows only (no fetching). */
export function MollieStatusRows({ status }) {
  if (!status) return <p className="text-xs text-muted-fg">Mollie status unavailable.</p>;
  const methods = (status.methods_enabled ?? []).map((m) => METHOD_LABEL[m] ?? m);
  return (
    <div className="space-y-1.5" data-testid="admin-mollie-rows">
      <Row label="Status">
        <span className={status.ready ? "text-success" : "text-destructive"} data-testid="admin-mollie-state">{mollieStateLabel(status)}</span>
      </Row>
      {status.connected && <Row label="Mollie account">{status.organization_name || "—"}</Row>}
      {status.connected && <Row label="Methods on">{methods.length ? methods.join(", ") : "None"}</Row>}
      {status.last_error && <Row label="Last error">{status.last_error}</Row>}
      {status.last_synced_at && <Row label="Last checked">{formatDateTime(status.last_synced_at)}</Row>}
      {status.switch_at && <Row label="Switch-over">{formatDateTime(status.switch_at)}{status.switch_active ? " (active)" : ""}</Row>}
      {status.testmode && <Row label="Mode">Test mode</Row>}
      {!status.configured && <p className="text-[10px] text-muted-fg">Mollie Connect is not configured on the server.</p>}
    </div>
  );
}

/** Partner detail: fetches the status itself, with a Refresh button. */
export function PartnerMollieSection({ partnerId }) {
  const { data, isLoading, isError } = usePartnerMollie(partnerId);
  const sync = useSyncPartnerMollie(partnerId);
  return (
    <div className="rounded-lg border border-border bg-surface p-4 space-y-3" data-testid="admin-partner-mollie">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium uppercase tracking-wider text-muted-fg">Mollie</p>
        <button
          type="button"
          onClick={() => sync.mutate()}
          disabled={sync.isPending || isLoading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-medium text-charcoal hover:bg-surface-muted disabled:opacity-50 cursor-pointer"
          data-testid="admin-mollie-refresh"
        >
          {sync.isPending ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <RefreshCw className="size-3.5" aria-hidden="true" />}
          Refresh
        </button>
      </div>
      {isLoading ? (
        <p className="text-xs text-muted-fg">Loading…</p>
      ) : isError ? (
        <p className="text-xs text-destructive">Could not load the Mollie status.</p>
      ) : (
        <MollieStatusRows status={data} />
      )}
      {sync.isError && <p role="alert" className="text-xs text-destructive">Refreshing from Mollie did not work.</p>}
    </div>
  );
}
