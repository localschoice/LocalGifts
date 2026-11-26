"use client";

/**
 * #62 Admin Gift Translations (24 Nov 2026): inside the existing Gift review, Admin sees the Dutch and English Gift name and
 * description side by side, the completeness of both languages, and can add or correct them before approving. Saves through the
 * same admin base-field endpoint the Gift admin page uses (PUT /api/admin/give/gifts/:id), so there is no second edit path.
 */
import { useState } from "react";
import { CheckCircle2, AlertTriangle, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useUpdateGiveGiftBaseFields } from "@/hooks/useGiveGift";

const FIELDS = [
  ["title_nl", "Name (NL)"], ["title_en", "Name (EN)"],
  ["description_nl", "Description (NL)"], ["description_en", "Description (EN)"],
];
const filled = (v) => typeof v === "string" && v.trim().length > 0;

export default function GiftTranslationsPanel({ gift, editable, onSaved }) {
  const update = useUpdateGiveGiftBaseFields(gift?.id);
  const [form, setForm] = useState(null);
  const [error, setError] = useState("");
  if (!gift) return null;

  const missing = FIELDS.filter(([k]) => !filled(gift[k])).map(([, label]) => label);
  const complete = missing.length === 0;

  const save = async () => {
    setError("");
    const patch = Object.fromEntries(FIELDS.map(([k]) => [k, form[k].trim()]).filter(([k, v]) => v !== (gift[k] ?? "")));
    if (!filled(patch.title_nl ?? gift.title_nl) && !filled(patch.title_en ?? gift.title_en)) { setError("A name is required."); return; }
    try {
      if (Object.keys(patch).length) await update.mutateAsync(patch);
      onSaved?.(patch);
      setForm(null);
    } catch (err) {
      setError(err?.message ?? "Could not save the translations.");
    }
  };

  return (
    <div data-testid="gift-translations">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wider text-muted-fg">Translations</p>
        {editable && !form && (
          <Button variant="outline" size="sm" className="h-7 cursor-pointer gap-1 text-xs" data-testid="gift-translations-edit"
            onClick={() => setForm(Object.fromEntries(FIELDS.map(([k]) => [k, gift[k] ?? ""])))}>
            <Pencil size={12} aria-hidden="true" /> Edit
          </Button>
        )}
      </div>
      <p data-testid="gift-translations-status" data-complete={complete ? "true" : "false"}
        className={`mb-2 flex items-start gap-1.5 rounded-md border p-2 text-xs ${complete ? "border-green-200 bg-green-50 text-green-700" : "border-yellow-200 bg-yellow-50 text-yellow-800"}`}>
        {complete ? <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" /> : <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />}
        <span>{complete ? "Dutch and English complete" : "Translation incomplete"}{!complete && <span className="block">{missing.map((m, i) => <span key={m}>{i > 0 && ", "}<span>{m}</span></span>)}</span>}</span>
      </p>
      {form ? (
        <div className="space-y-2">
          {FIELDS.map(([k, label]) => (
            <label key={k} className="block text-xs text-muted-fg">
              {label}
              {k.startsWith("title")
                ? <Input value={form[k]} onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))} className="mt-1 h-8 text-sm" data-testid={`gift-tr-${k}`} />
                : <Textarea value={form[k]} onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))} rows={3} className="mt-1 text-sm" data-testid={`gift-tr-${k}`} />}
            </label>
          ))}
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" className="cursor-pointer" onClick={() => { setForm(null); setError(""); }} disabled={update.isPending}>Cancel</Button>
            <Button size="sm" className="cursor-pointer" onClick={save} disabled={update.isPending} data-testid="gift-translations-save">{update.isPending ? "Saving…" : "Save"}</Button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {["nl", "en"].map((l) => (
            <div key={l} className="rounded-md border border-border p-2" data-testid={`gift-tr-col-${l}`}>
              <p className="mb-1 text-[11px] font-semibold uppercase text-muted-fg">{l.toUpperCase()}</p>
              <p className="text-xs font-medium text-charcoal">{gift[`title_${l}`] || <span className="opacity-40">—</span>}</p>
              <p className="mt-1 whitespace-pre-wrap text-xs text-muted-fg">{gift[`description_${l}`] || <span className="opacity-40">—</span>}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
