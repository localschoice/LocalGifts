"use client";

/**
 * Selected · Haarlem 30: add, edit or replace a business (client, 1 Jan 2027). Add and replace copy the ideas, photos and texts
 * of the business chosen under "Based on", with its name replaced by the new name; the envelope for the email is drawn
 * automatically. A replacement takes over the number of the business it replaces.
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useChangeSelectedBusiness } from "@/hooks/useSelectedHaarlem";
import { businessError, businessSchema } from "./businessSchema";

const selectClass = "h-9 w-full rounded-md border border-border bg-surface px-3 text-sm";
const TITLES = { add: "Add business", edit: "Edit business", replace: "Replace business" };

function Field({ id, label, error, children }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

export function BusinessDialog({ mode, business, data, onClose }) {
  const change = useChangeSelectedBusiness();
  const all = data.businesses;
  const nextNumber = Math.max(0, ...all.map((b) => b.candidate_id)) + 1;
  const [v, setV] = useState(() => (mode === "edit"
    ? { name: business.name, area: business.area, category: business.category, single: business.single, candidate_id: business.candidate_id }
    : { name: "", area: business?.area ?? "", category: business?.category ?? data.options.categories[0], single: false, candidate_id: mode === "replace" ? business.candidate_id : nextNumber }));
  const [basedOn, setBasedOn] = useState(business?.slug ?? all[0]?.slug ?? "");
  const [months, setMonths] = useState("");
  const [errors, setErrors] = useState({});
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: k === "single" ? e.target.value === "single" : e.target.value }));
  const renaming = mode === "edit" && v.name.trim() !== business.name;
  const base = all.find((b) => b.slug === basedOn);

  const submit = () => {
    const r = businessSchema.safeParse(v);
    const errs = {};
    if (!r.success) for (const i of r.error.issues) errs[i.path[0]] ??= i.message;
    if (mode !== "edit" && !months) errs.months = "Choose an offer level.";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const body = { ...r.data, op: mode, ...(mode !== "add" ? { slug: business.slug, version: business.version } : {}) };
    if (mode !== "edit") Object.assign(body, { based_on: basedOn, months: Number(months) });
    change.mutate(body, {
      onSuccess: onClose,
      onError: (err) => { if (err?.data?.field) setErrors({ [err.data.field]: err.data.message }); },
    });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !change.isPending && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto" data-testid="business-dialog">
        <DialogHeader>
          <DialogTitle>{TITLES[mode]}</DialogTitle>
          <DialogDescription>
            {mode === "replace" ? <><span>The new business takes over the number of the business it replaces:</span> {business.candidate_id} · {business.name}. <span>The replaced business is hidden and its personal link stops; it can be restored later.</span></>
              : mode === "add" ? "The new business gets its own personal link and invitation email."
                : "Changes show in the invitation emails and on the personal page."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <Field id="biz-name" label="Business name" error={errors.name}>
            <Input id="biz-name" value={v.name} maxLength={60} onChange={set("name")} data-testid="business-name" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="biz-area" label="Area" error={errors.area}>
              <Input id="biz-area" list="biz-areas" value={v.area} maxLength={40} onChange={set("area")} data-testid="business-area" />
              <datalist id="biz-areas">{data.options.areas.map((a) => <option key={a} value={a} />)}</datalist>
            </Field>
            <Field id="biz-category" label="Category" error={errors.category}>
              <select id="biz-category" value={v.category} onChange={set("category")} className={selectClass} data-testid="business-category">
                {data.options.categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
            <Field id="biz-single" label="Address the owner as (jullie for a team, jij for one person)" error={errors.single}>
              <select id="biz-single" value={v.single ? "single" : "plural"} onChange={set("single")} className={selectClass} data-testid="business-single">
                <option value="plural">jullie</option>
                <option value="single">jij</option>
              </select>
            </Field>
            <Field id="biz-number" label="Number" error={errors.candidate_id}>
              <Input id="biz-number" type="number" min={1} max={999} value={v.candidate_id} onChange={set("candidate_id")} disabled={mode === "replace"} data-testid="business-number" />
            </Field>
          </div>

          {mode !== "edit" && (
            <>
              <Field id="biz-base" label="Based on" error={errors.based_on}>
                <select id="biz-base" value={basedOn} onChange={(e) => setBasedOn(e.target.value)} className={selectClass} data-testid="business-based-on">
                  {all.map((b) => <option key={b.slug} value={b.slug}>{b.candidate_id} {b.name} · {b.campaign}</option>)}
                </select>
              </Field>
              <p className="rounded-md border border-border bg-muted p-3 text-xs text-charcoal">
                <span>The two ideas, photos and texts of</span> {base?.name} <span>are copied, with its name replaced by the new name. Check and adjust the texts in Invitation emails before sending.</span>
              </p>
              <Field id="biz-months" label="Offer level (months included in year one)" error={errors.months}>
                <select id="biz-months" value={months} onChange={(e) => setMonths(e.target.value)} className={selectClass} data-testid="business-months">
                  <option value="">—</option>
                  {data.options.offer_months.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </Field>
            </>
          )}

          {renaming && (
            <p role="status" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900" data-testid="business-rename-warning">
              A personal link already sent with the old name stops working. Send a new invitation after renaming.
            </p>
          )}
          {change.isError && !change.error?.data?.field && <p role="alert" className="text-sm text-red-600" data-testid="business-error">{businessError(change.error)}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={change.isPending}>Cancel</Button>
          <Button onClick={submit} disabled={change.isPending} data-testid="business-save">{change.isPending ? "Saving…" : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
