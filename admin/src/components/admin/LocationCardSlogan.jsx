"use client";

/**
 * Voucher Strategy 1.0: the short line on a Gift card's front. No business tagline exists in the data, so this is an optional Admin-only
 * field: left empty, the card simply has no slogan (one is never invented). Saved on its own, because the full location form validates
 * unrelated required fields. Gifts already sold keep the slogan frozen in their purchase snapshot.
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useUpdateLocation } from "@/hooks/useLocations";

export const CARD_SLOGAN_MAX = 80;

export default function LocationCardSlogan({ location, onSaved }) {
  const update = useUpdateLocation();
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState("");
  const editing = draft !== null;

  const save = async () => {
    setError("");
    try {
      await update.mutateAsync({
        id: location.id,
        data: {
          card_slogan_nl: draft.nl.trim() || null,
          card_slogan_en: draft.en.trim() || null,
          // The update endpoint 400s ANY edit while a row stores `*_active` true with no link (see GiveBusinessEditForm.jsx), so the pair is
          // re-asserted here, keeping a real stored setting.
          order_active: location.order_link ? (location.order_active ?? true) : false,
          book_active: location.book_link ? (location.book_active ?? true) : false,
        },
      });
      await onSaved?.();
      setDraft(null);
    } catch (err) {
      setError(err.data?.error ?? err.message ?? "Could not save the slogan.");
    }
  };

  return (
    <div className="mt-3 rounded-lg border border-border bg-surface p-3" data-testid="card-slogan">
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <p className="text-xs text-muted-fg">Gift card slogan (optional, Admin only)</p>
        {!editing && (
          <button type="button" onClick={() => { setError(""); setDraft({ nl: location.card_slogan_nl ?? "", en: location.card_slogan_en ?? "" }); }} className="text-xs font-medium text-primary hover:underline cursor-pointer">Edit</button>
        )}
      </div>
      {editing ? (
        <div className="space-y-2">
          <Input aria-label="Slogan NL" placeholder="Slogan (NL)" maxLength={CARD_SLOGAN_MAX} value={draft.nl} onChange={(e) => setDraft((d) => ({ ...d, nl: e.target.value }))} className="text-sm" />
          <Input aria-label="Slogan EN" placeholder="Slogan (EN)" maxLength={CARD_SLOGAN_MAX} value={draft.en} onChange={(e) => setDraft((d) => ({ ...d, en: e.target.value }))} className="text-sm" />
          <p className="text-[11px] text-muted-fg">Up to {CARD_SLOGAN_MAX} characters. Leave empty for no slogan on the card.</p>
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="outline" className="cursor-pointer" disabled={update.isPending} onClick={() => setDraft(null)}>Cancel</Button>
            <Button type="button" size="sm" className="cursor-pointer" disabled={update.isPending} onClick={save}>{update.isPending ? "Saving…" : "Save"}</Button>
          </div>
        </div>
      ) : (
        <>
          <p className="text-sm text-charcoal">NL: {location.card_slogan_nl || <span className="opacity-40">—</span>}</p>
          <p className="text-sm text-charcoal">EN: {location.card_slogan_en || <span className="opacity-40">—</span>}</p>
        </>
      )}
    </div>
  );
}
