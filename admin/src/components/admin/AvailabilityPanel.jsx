"use client";

/**
 * Review #10 - Admin control for the three consumer-facing states of a Gift or
 * a business: LIVE / STOPPED_FOR_SALE / NOT_REDEEMABLE.
 *  - Every change needs a written reason and is audited.
 *  - Stopped for sale only stops new sales; vouchers already bought keep working.
 *  - Not redeemable also blocks using vouchers, so it shows what is outstanding
 *    first and needs an explicit "truly impossible" confirmation.
 *  - Nothing here creates credit, replacements or compensation.
 */
import { useEffect, useImperativeHandle, useRef, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAvailability, useSetAvailability, useCloseBusiness } from "@/hooks/useAvailability";
import { formatDate } from "@/utils";

const STATES = [
  { value: "live", label: "Live", hint: "On sale and redeemable as normal." },
  { value: "stopped_for_sale", label: "Stopped for sale", hint: "No new sales. Vouchers already bought stay redeemable." },
  { value: "not_redeemable", label: "Not redeemable", hint: "No sales and no redemption. Only when it is truly impossible to honour vouchers." },
];
const euro = (cents) => `€${((cents ?? 0) / 100).toFixed(2)}`;

/**
 * `controlRef` / `onDirtyChange` (optional) let a parent page drive this panel from its own header
 * "Save changes" button: the parent learns when a different state has been picked, and can ask the
 * panel to save it (`save()`), check whether the required reason/confirmation is there (`canSave()`),
 * or jump to the field that is missing (`focusMissing()`).
 */
export default function AvailabilityPanel({ target, id, controlRef, onDirtyChange }) {
  const { data, isLoading } = useAvailability(target, id);
  const setAvail = useSetAvailability(target, id);
  const closeBiz = useCloseBusiness(id);
  const [state, setState] = useState(null);
  const [reason, setReason] = useState("");
  const [effect, setEffect] = useState("");
  const [resolution, setResolution] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const reasonRef = useRef(null);

  const chosenState = state ?? data?.state;
  const stateDirty = !!data && state !== null && state !== data.state;
  const canSave = !!reason.trim() && (chosenState !== "not_redeemable" || confirmed);

  useEffect(() => { onDirtyChange?.(stateDirty); }, [stateDirty, onDirtyChange]);
  useImperativeHandle(controlRef, () => ({
    save: () => apply(),
    canSave: () => canSave,
    reset: () => { reset(); setError(""); },
    focusMissing: () => {
      setError(!reason.trim() ? "Add a reason for this availability change." : "Tick the confirmation to continue.");
      reasonRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      reasonRef.current?.focus();
    },
  }));

  if (isLoading || !data) {
    return (
      <div className="rounded-lg border p-4 text-sm text-muted-fg">
        <Loader2 className="mr-2 inline size-4 animate-spin" />Loading availability…
      </div>
    );
  }

  const chosen = state ?? data.state;
  const o = data.outstanding;
  const busy = setAvail.isPending || closeBiz.isPending;

  function reset() {
    setState(null);
    setReason("");
    setEffect("");
    setResolution("");
    setConfirmed(false);
  }

  async function apply() {
    setError("");
    try {
      await setAvail.mutateAsync({ state: chosen, reason, effect, resolution, impossible_confirmed: confirmed });
      reset();
    } catch (e) {
      setError(e?.message || "Could not save");
    }
  }

  async function close() {
    setError("");
    try {
      await closeBiz.mutateAsync({ reason, effect });
      reset();
    } catch (e) {
      setError(e?.message || "Could not stop sales");
    }
  }

  return (
    <section className="space-y-3 rounded-lg border p-4" data-testid="availability-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-charcoal">Availability</h2>
        <span data-testid="availability-current" className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium">
          Customers see: {data.consumer_state.replaceAll("_", " ")}
        </span>
      </div>

      {data.reason && (
        <p className="text-xs text-muted-fg">
          Current: <b>{data.state.replaceAll("_", " ")}</b> - {data.reason}
          {data.effect ? ` (effect: ${data.effect})` : ""}
        </p>
      )}

      <div className="grid gap-2 sm:grid-cols-3">
        {STATES.map((s) => (
          <label key={s.value} className={`cursor-pointer rounded-md border p-2 text-xs ${chosen === s.value ? "border-gold bg-gold/10" : ""}`}>
            <input type="radio" name={`avail-${target}-${id}`} className="mr-1.5" checked={chosen === s.value} onChange={() => setState(s.value)} />
            <b>{s.label}</b>
            <span className="mt-1 block text-muted-fg">{s.hint}</span>
          </label>
        ))}
      </div>

      <div className="rounded-md bg-muted/50 p-2 text-xs" data-testid="availability-outstanding">
        Outstanding: {o.unredeemed_instances} unredeemed voucher(s) worth {euro(o.unredeemed_value_cents)}
        {o.scheduled_unsent > 0 && `, ${o.scheduled_unsent} scheduled and not yet sent`}; {o.unpaid_payout_instances} redeemed and not yet paid out ({euro(o.unpaid_payout_cents)}).
      </div>

      <Textarea placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} data-testid="availability-reason" ref={reasonRef} />
      <Textarea placeholder="Effect on purchases (optional)" value={effect} onChange={(e) => setEffect(e.target.value)} rows={1} />
      <Textarea placeholder="Resolution / next steps (optional)" value={resolution} onChange={(e) => setResolution(e.target.value)} rows={1} />

      {chosen === "not_redeemable" && (
        <label className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
          <span>
            <input type="checkbox" className="mr-1.5" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} data-testid="availability-confirm" />
            I checked the outstanding balances, Gifts and payouts above and confirm redemption is truly impossible. No credit, replacement or compensation is created automatically.
          </span>
        </label>
      )}

      {error && <p className="text-xs text-destructive">{error}</p>}

      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          className="cursor-pointer bg-gold text-black hover:bg-gold-hover"
          disabled={busy || !reason.trim() || (chosen === "not_redeemable" && !confirmed)}
          onClick={apply}
          data-testid="availability-save"
        >
          {setAvail.isPending && <Loader2 className="mr-1 size-3.5 animate-spin" />}Save availability
        </Button>
        {!busy && (!reason.trim() || (chosen === "not_redeemable" && !confirmed)) && (
          <span className="self-center text-xs text-muted-fg" data-testid="availability-save-hint">
            {!reason.trim() ? "Add a reason to save." : "Tick the confirmation to save."}
          </span>
        )}
        {target === "location" && data.state === "live" && (
          <Button size="sm" variant="outline" className="cursor-pointer" disabled={busy || !reason.trim()} onClick={close} data-testid="availability-close-business">
            Close business (stop sales first)
          </Button>
        )}
      </div>

      {data.history?.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-fg">History ({data.history.length})</summary>
          <ul className="mt-2 space-y-1">
            {data.history.map((h) => (
              <li key={h.id}>
                {formatDate(h.created_at)} - {h.metadata?.before?.state ?? "live"} → {h.metadata?.after?.state} - {h.reason}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
