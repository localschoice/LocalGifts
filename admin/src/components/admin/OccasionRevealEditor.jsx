"use client";

/**
 * Gift Reveal V10 — edit one occasion's Reveal page-1 copy (give_occasion_reveal, migration 219) from Admin -> Taxonomy -> Occasions.
 * The occasion itself (labels, order, active) stays managed by the Taxonomy list; this sheet only edits its teaser copy.
 *
 * Icons live in the customer app (local-gifts/public/reveal/occasions/). They are shown from NEXT_PUBLIC_LG_APP_URL when it is set,
 * otherwise only the file name is shown.
 */
import { useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { useSaveOccasionReveal } from "@/hooks/useOccasionReveal";
import { occasionRevealSchema, flattenRevealErrors, REVEAL_TEXT_FIELDS } from "@/lib/validations/occasionReveal";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export const UNIVERSAL_REVEAL_KEY = "occasion.general";
const LG_APP_URL = (process.env.NEXT_PUBLIC_LG_APP_URL ?? "").replace(/\/$/, "");
const DEFAULT_ACCENT = "#E92720";
const DEFAULT_BACKGROUND = "#FFF3F2";
const LOCALES = [
  { key: "nl", label: "Nederlands" },
  { key: "en", label: "English" },
];

export function occasionIconUrl(file) {
  return LG_APP_URL && file ? `${LG_APP_URL}/reveal/occasions/${encodeURIComponent(file)}` : null;
}

export function OccasionIcon({ file, accent, background, size = 40 }) {
  const url = occasionIconUrl(file);
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full"
      style={{ width: size, height: size, background: background || DEFAULT_BACKGROUND, color: accent || DEFAULT_ACCENT }}
      title={file || "No icon"}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- a small SVG from the customer app, no optimisation needed
        <img src={url} alt="" className="size-3/5 object-contain" />
      ) : (
        <span className="px-1 text-center text-[8px] leading-tight break-all">{file ? file.replace(/\.svg$/, "") : "—"}</span>
      )}
    </span>
  );
}

const emptySide = () => ({ overline: "", headline_black: "", headline_accent: "", preview_label: "", preview_text: "", icon_alt: "" });

function initialForm(reveal, fallbackCategory) {
  return {
    category_key: reveal?.category_key ?? fallbackCategory ?? "",
    icon_asset: reveal?.icon_asset ?? "",
    icon_accent: reveal?.icon_accent ?? "",
    icon_background: reveal?.icon_background ?? "",
    shortcut_rank: reveal?.shortcut_rank != null ? String(reveal.shortcut_rank) : "",
    copy: {
      nl: { ...emptySide(), ...(reveal?.copy?.nl ?? {}) },
      en: { ...emptySide(), ...(reveal?.copy?.en ?? {}) },
    },
  };
}

/** Live mini preview of Reveal page 1 (overline, two-line headline, teaser card). */
function RevealPreview({ form, locale }) {
  const c = form.copy[locale];
  const accent = /^#[0-9A-Fa-f]{6}$/.test(form.icon_accent) ? form.icon_accent : DEFAULT_ACCENT;
  const background = /^#[0-9A-Fa-f]{6}$/.test(form.icon_background) ? form.icon_background : DEFAULT_BACKGROUND;
  return (
    <div className="rounded-2xl border border-border bg-white p-5 text-center" data-testid="reveal-preview">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ color: "#E92720" }}>{c.overline || "OVERLINE"}</p>
      <p className="mt-2 text-xl font-bold leading-tight text-black">{c.headline_black || "Headline"}</p>
      <p className="text-xl font-bold leading-tight" style={{ color: "#E92720" }}>{c.headline_accent || "accent line"}</p>
      <div className="mx-auto mt-4 flex max-w-xs items-center gap-3 rounded-xl border border-border bg-surface p-3 text-left shadow-sm">
        <OccasionIcon file={form.icon_asset} accent={accent} background={background} size={40} />
        <div className="min-w-0">
          <p className="truncate text-[10px] font-semibold uppercase tracking-wider text-muted-fg">{c.preview_label || "CARD LABEL"}</p>
          <p className="truncate text-sm text-charcoal">{c.preview_text || "Card text"}</p>
        </div>
      </div>
    </div>
  );
}

function Field({ label, error, hint, children }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      {children}
      {error ? <p className="text-[11px] text-destructive">{error}</p> : hint ? <p className="text-[11px] text-muted-fg">{hint}</p> : null}
    </div>
  );
}

export default function OccasionRevealEditor({ occasion, categories, icons, onClose }) {
  const reveal = occasion.reveal;
  const [form, setForm] = useState(() => initialForm(reveal, categories.find((c) => c.key === "occasion_category.general")?.key));
  const [locale, setLocale] = useState("nl");
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [saved, setSaved] = useState(false);
  const save = useSaveOccasionReveal();

  const setTop = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const setCopy = (loc, key, value) => setForm((f) => ({ ...f, copy: { ...f.copy, [loc]: { ...f.copy[loc], [key]: value } } }));
  const iconOptions = [...new Set([...(icons ?? []), form.icon_asset].filter(Boolean))].sort();

  async function submit() {
    setServerError("");
    setSaved(false);
    const parsed = occasionRevealSchema.safeParse(form);
    if (!parsed.success) {
      const errs = flattenRevealErrors(parsed.error);
      setErrors(errs);
      const bad = Object.keys(errs).find((k) => k.startsWith("copy."));
      if (bad) setLocale(bad.split(".")[1]);
      return;
    }
    setErrors({});
    const v = parsed.data;
    const strip = (s) => Object.fromEntries(Object.entries(s).filter(([k, val]) => k !== "icon_alt" || val));
    try {
      await save.mutateAsync({
        itemId: occasion.item_id,
        data: {
          category_key: v.category_key,
          icon_asset: v.icon_asset || null,
          icon_accent: v.icon_accent || null,
          icon_background: v.icon_background || null,
          shortcut_rank: v.shortcut_rank === "" ? null : v.shortcut_rank,
          copy: { nl: strip(v.copy.nl), en: strip(v.copy.en) },
          expected_updated_at: reveal?.updated_at ?? null,
        },
      });
      setSaved(true);
    } catch (err) {
      const code = err.data?.error;
      if (err.status === 409) setServerError("Someone changed this occasion's Reveal copy since you opened it. Close and open it again to see the latest version.");
      else if (code === "migration_pending") setServerError("Reveal copy cannot be saved yet: database migration 219 has not been applied.");
      else if (code === "invalid_reveal_copy") { setErrors(Object.fromEntries(Object.entries(err.data.errors ?? {}).map(([k, m]) => [k, m === "too_long" ? "Too long" : m === "unknown" ? "Unknown category" : m === "required" ? "Required" : "Invalid"]))); setServerError("Please fix the marked fields."); }
      else setServerError(code ?? err.message ?? "Could not save.");
    }
  }

  return (
    <Sheet open onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}>
      <SheetContent side="right" className="w-full overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-3xl" data-testid="reveal-editor">
        <SheetHeader>
          <SheetTitle>Reveal copy · {occasion.label_en} <span className="font-normal text-muted-fg">/ {occasion.label_nl}</span></SheetTitle>
          <SheetDescription>
            What the recipient sees on Reveal page 1 for this occasion. Gifts already bought keep the copy they were issued with.
            {reveal?.reveal_key && <> Key: <span className="font-mono">{reveal.reveal_key}</span>{reveal.content_version ? ` · version ${reveal.content_version}` : ""}</>}
          </SheetDescription>
        </SheetHeader>

        <div className="grid gap-6 px-4 pb-6 md:grid-cols-[minmax(0,1fr)_260px]">
          <div className="min-w-0 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Category *" error={errors.category_key}>
                <Select value={form.category_key} onValueChange={(v) => setTop("category_key", v)}>
                  <SelectTrigger className="w-full cursor-pointer" data-testid="reveal-category"><SelectValue placeholder="Select a category…" /></SelectTrigger>
                  <SelectContent>
                    {categories.map((c) => <SelectItem key={c.key} value={c.key}>{c.label_en} <span className="text-muted-fg">/ {c.label_nl}</span></SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Shortcut rank" error={errors.shortcut_rank} hint="1 to 12 shows it as a checkout shortcut; empty = not a shortcut">
                <Input type="number" min={1} max={12} value={form.shortcut_rank} onChange={(e) => setTop("shortcut_rank", e.target.value)} data-testid="reveal-rank" />
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
              <Field label="Icon" error={errors.icon_asset} hint={LG_APP_URL ? "SVG in the customer app's /reveal/occasions/" : "Set NEXT_PUBLIC_LG_APP_URL to see the icons"}>
                <div className="flex items-center gap-2">
                  <OccasionIcon file={form.icon_asset} accent={form.icon_accent} background={form.icon_background} size={36} />
                  <Input list="reveal-icon-options" value={form.icon_asset} onChange={(e) => setTop("icon_asset", e.target.value)} placeholder="00_general.svg" data-testid="reveal-icon" />
                  <datalist id="reveal-icon-options">{iconOptions.map((f) => <option key={f} value={f} />)}</datalist>
                </div>
              </Field>
              {[["icon_accent", "Accent"], ["icon_background", "Background"]].map(([key, label]) => (
                <Field key={key} label={label} error={errors[key]}>
                  <div className="flex items-center gap-1.5">
                    <input type="color" aria-label={`${label} colour`} className="h-9 w-9 cursor-pointer rounded border border-border bg-transparent p-0.5"
                      value={/^#[0-9A-Fa-f]{6}$/.test(form[key]) ? form[key] : key === "icon_accent" ? DEFAULT_ACCENT : DEFAULT_BACKGROUND}
                      onChange={(e) => setTop(key, e.target.value.toUpperCase())} />
                    <Input className="w-24 font-mono text-xs" value={form[key]} placeholder="#RRGGBB" onChange={(e) => setTop(key, e.target.value)} />
                  </div>
                </Field>
              ))}
            </div>

            <div className="flex gap-2" role="tablist">
              {LOCALES.map((l) => {
                const hasError = Object.keys(errors).some((k) => k.startsWith(`copy.${l.key}.`));
                return (
                  <button key={l.key} type="button" role="tab" aria-selected={locale === l.key} onClick={() => setLocale(l.key)} data-testid={`reveal-tab-${l.key}`}
                    className={cn("cursor-pointer rounded-full border px-3 py-1 text-xs font-medium", locale === l.key ? "border-gold bg-gold/15 text-charcoal" : "border-border text-muted-fg hover:text-charcoal", hasError && "border-destructive text-destructive")}>
                    {l.label}{hasError ? " ·  !" : ""}
                  </button>
                );
              })}
            </div>

            <div className="grid gap-3 sm:grid-cols-2" key={locale}>
              {REVEAL_TEXT_FIELDS.map((f) => (
                <Field key={f.key} label={`${f.label} *`} hint={`${f.hint} · ${form.copy[locale][f.key].length}/80`} error={errors[`copy.${locale}.${f.key}`]}>
                  <Input value={form.copy[locale][f.key]} maxLength={80} onChange={(e) => setCopy(locale, f.key, e.target.value)} data-testid={`reveal-${locale}-${f.key}`} />
                </Field>
              ))}
              <Field label="Icon alt text" hint="Optional, for screen readers" error={errors[`copy.${locale}.icon_alt`]}>
                <Input value={form.copy[locale].icon_alt} maxLength={120} onChange={(e) => setCopy(locale, "icon_alt", e.target.value)} />
              </Field>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-fg">Preview · page 1 ({locale.toUpperCase()})</p>
            <RevealPreview form={form} locale={locale} />
          </div>
        </div>

        <div className="sticky bottom-0 mt-auto flex flex-wrap items-center justify-end gap-2 border-t border-border bg-popover px-4 py-3">
          {serverError && <p className="mr-auto text-sm text-destructive" data-testid="reveal-error">{serverError}</p>}
          {saved && !serverError && <p className="mr-auto flex items-center gap-1.5 text-sm text-success" data-testid="reveal-saved"><CheckCircle2 size={15} /> Saved. New Gifts use this copy straight away.</p>}
          <Button variant="outline" size="sm" className="cursor-pointer" onClick={onClose} disabled={save.isPending}>{saved ? "Close" : "Cancel"}</Button>
          <Button size="sm" className="cursor-pointer bg-gold text-black hover:bg-gold-hover" onClick={submit} disabled={save.isPending || saved} data-testid="reveal-save">
            {save.isPending && <Loader2 size={13} className="animate-spin" />} Save Reveal copy
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
