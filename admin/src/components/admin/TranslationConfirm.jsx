"use client";

/**
 * A5 (18 Nov 2026): businesses write a Gift in their own language only; Admin checks / adds the Dutch and English Gift text during this
 * review. Approving needs this explicit confirmation (the server checks it too, and that both languages are filled in).
 */
export default function TranslationConfirm({ checked, onChange, hint }) {
  return (
    <label className="flex items-start gap-2 rounded-lg border border-border bg-surface-muted/50 p-2.5 text-sm text-charcoal" data-testid="translation-confirm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-4 shrink-0 cursor-pointer" data-testid="translation-confirm-input" />
      <span>
        I checked the Dutch and English Gift text (title, description, conditions) and added or corrected the translations.
        {hint && <span className="mt-0.5 block text-xs text-muted-fg">{hint}</span>}
      </span>
    </label>
  );
}
