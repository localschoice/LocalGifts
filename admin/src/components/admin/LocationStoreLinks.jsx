"use client";

/**
 * Store Page Social & Website Links V1.1 (client 7 Dec 2026): Admin adds, edits or removes the business's Instagram, Facebook and Website
 * links. Stored on the existing `locations.social_links` / `locations.website`; the server validates them (https only, Instagram / Facebook
 * domains) and refuses anything else. Saved on its own, like LocationCardSlogan, because the full location form validates unrelated
 * required fields. All three empty = the Store Page shows the business's Google Maps page, or else keeps the category tile.
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useUpdateLocation } from "@/hooks/useLocations";

const FIELDS = [
  { key: "instagram", label: "Instagram URL", placeholder: "https://www.instagram.com/business" },
  { key: "facebook", label: "Facebook URL", placeholder: "https://www.facebook.com/business" },
  { key: "website", label: "Website URL", placeholder: "https://business.nl" },
];

export default function LocationStoreLinks({ location, onSaved }) {
  const update = useUpdateLocation();
  const [draft, setDraft] = useState(null);
  const [errors, setErrors] = useState({});
  const editing = draft !== null;
  const current = { instagram: location.social_links?.instagram ?? "", facebook: location.social_links?.facebook ?? "", website: location.website ?? "" };

  const save = async () => {
    setErrors({});
    const social = { ...(location.social_links ?? {}) };
    for (const key of ["instagram", "facebook"]) {
      if (draft[key].trim()) social[key] = draft[key].trim(); else delete social[key];
    }
    try {
      await update.mutateAsync({
        id: location.id,
        data: {
          website: draft.website.trim() || null,
          social_links: social,
          // see LocationCardSlogan: the update endpoint 400s an edit while a row stores `*_active` true with no link
          order_active: location.order_link ? (location.order_active ?? true) : false,
          book_active: location.book_link ? (location.book_active ?? true) : false,
        },
      });
      await onSaved?.();
      setDraft(null);
    } catch (err) {
      const fieldErrors = err.data?.errors;
      setErrors(fieldErrors && typeof fieldErrors === "object" ? fieldErrors : { form: err.data?.message ?? err.message ?? "Could not save the links." });
    }
  };

  return (
    <div className="mt-3 rounded-lg border border-border bg-surface p-3" data-testid="store-links">
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <p className="text-xs text-muted-fg">Store Page links (Instagram, Facebook, Website; optional)</p>
        {!editing && (
          <button type="button" onClick={() => { setErrors({}); setDraft(current); }} className="cursor-pointer text-xs font-medium text-primary hover:underline" data-testid="store-links-edit">Edit</button>
        )}
      </div>
      {editing ? (
        <div className="space-y-2">
          {FIELDS.map(({ key, label, placeholder }) => (
            <div key={key}>
              <label htmlFor={`store-link-${key}`} className="mb-0.5 block text-[11px] text-muted-fg">{label}</label>
              <Input id={`store-link-${key}`} inputMode="url" placeholder={placeholder} value={draft[key]} aria-invalid={!!errors[key]} onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))} className="text-sm" data-testid={`store-link-${key}`} />
              {errors[key] && <p className="mt-0.5 text-xs text-destructive" data-testid={`store-link-${key}-error`}>{errors[key]}</p>}
            </div>
          ))}
          <p className="text-[11px] text-muted-fg">HTTPS links only. Leave a field empty to remove that link.</p>
          {errors.form && <p className="text-xs text-destructive">{errors.form}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="outline" className="cursor-pointer" disabled={update.isPending} onClick={() => setDraft(null)}>Cancel</Button>
            <Button type="button" size="sm" className="cursor-pointer" disabled={update.isPending} onClick={save} data-testid="store-links-save">{update.isPending ? "Saving…" : "Save"}</Button>
          </div>
        </div>
      ) : (
        <dl className="space-y-0.5 text-sm text-charcoal">
          {FIELDS.map(({ key, label }) => (
            <div key={key} className="flex gap-1.5">
              <dt className="shrink-0 text-muted-fg">{label.replace(" URL", "")}:</dt>
              <dd className="min-w-0 break-all" data-testid={`store-link-${key}-value`}>
                {current[key] ? <a href={current[key]} target="_blank" rel="noopener noreferrer" className="text-gold underline underline-offset-2 hover:text-gold-hover">{current[key]}</a> : <span className="opacity-40">—</span>}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
