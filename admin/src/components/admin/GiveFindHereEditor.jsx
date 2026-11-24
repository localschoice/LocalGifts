"use client";

/**
 * Store Page tile 4 "Hier kom je voor / What you'll find" (ONE MASTER 13 Nov 2026 §08): Admin picks and orders 1-3 existing canonical
 * offerings (Give "Aanbod" offers and cuisines). Nothing is ranked automatically; with none chosen the tile is hidden on the Store Page.
 */
import { useState } from "react";
import { ArrowUp, ArrowDown, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUpdateGiveBusinessFindHere } from "@/hooks/useGiveBusiness";

const MAX = 3;

export default function GiveFindHereEditor({ businessId, setting }) {
  const update = useUpdateGiveBusinessFindHere(businessId);
  const [draft, setDraft] = useState(null); // null = show the saved value
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  if (!setting) return null;
  const options = setting.options ?? [];
  const byId = new Map(options.map((o) => [o.id, o]));
  const selected = (draft ?? setting.selected ?? []).filter((id) => byId.has(id));
  const set = (next) => { setDraft(next); setSaved(false); setError(""); };
  const move = (i, d) => { const n = [...selected]; [n[i], n[i + d]] = [n[i + d], n[i]]; set(n); };
  const label = (o) => `${o.label_nl} / ${o.label_en}`;

  async function save() {
    try {
      await update.mutateAsync(selected);
      setDraft(null); setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e) {
      setError(e?.message || "Could not save");
    }
  }

  return (
    <div className="space-y-3 lg:col-span-2" data-testid="find-here-editor">
      <div>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-charcoal">Store Page: &ldquo;Hier kom je voor&rdquo;</h2>
        <p className="text-xs text-muted-fg">Choose and order up to three offerings shown on the Store Page. None chosen = the tile is hidden. Nothing is ranked automatically.</p>
      </div>
      {!setting.available ? (
        <p className="rounded-md border border-border bg-surface p-3 text-xs text-muted-fg">Available once database migration 222 is applied.</p>
      ) : (
        <>
          <ol className="space-y-1.5">
            {selected.map((id, i) => (
              <li key={id} className="flex items-center gap-2 rounded-md border border-border bg-surface px-3 py-2 text-sm" data-testid="find-here-item">
                <span className="w-5 text-xs font-semibold text-muted-fg">{i + 1}.</span>
                <span className="flex-1">{label(byId.get(id))} <span className="text-xs text-muted-fg">({byId.get(id).kind === "offer" ? "offer" : "cuisine"})</span></span>
                <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="cursor-pointer rounded p-1 hover:bg-border/40 disabled:opacity-30"><ArrowUp size={14} /></button>
                <button type="button" aria-label="Move down" disabled={i === selected.length - 1} onClick={() => move(i, 1)} className="cursor-pointer rounded p-1 hover:bg-border/40 disabled:opacity-30"><ArrowDown size={14} /></button>
                <button type="button" aria-label="Remove" onClick={() => set(selected.filter((x) => x !== id))} className="cursor-pointer rounded p-1 hover:bg-border/40"><X size={14} /></button>
              </li>
            ))}
            {selected.length === 0 && <li className="text-xs text-muted-fg">Nothing chosen: the tile is hidden.</li>}
          </ol>
          {selected.length < MAX && (
            <select
              aria-label="Add an offering"
              className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm"
              value=""
              onChange={(e) => e.target.value && set([...selected, e.target.value])}
              data-testid="find-here-add"
            >
              <option value="">Add an offering ({MAX - selected.length} left)…</option>
              {["offer", "cuisine"].map((kind) => (
                <optgroup key={kind} label={kind === "offer" ? "Offers (Aanbod)" : "Cuisines"}>
                  {options.filter((o) => o.kind === kind && !selected.includes(o.id)).map((o) => <option key={o.id} value={o.id}>{label(o)}</option>)}
                </optgroup>
              ))}
            </select>
          )}
          <div className="flex items-center gap-2">
            <Button size="sm" className="cursor-pointer bg-gold text-black hover:bg-gold-hover" onClick={save} disabled={update.isPending || draft === null} data-testid="find-here-save">
              {update.isPending && <Loader2 size={13} className="animate-spin" />}
              Save
            </Button>
            {saved && <span className="text-xs text-success">Saved.</span>}
            {error && <span className="text-xs text-destructive">{error}</span>}
          </div>
        </>
      )}
    </div>
  );
}
