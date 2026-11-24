"use client";

import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import { dealSchema, WEEKDAYS, VISIBILITY_OPTIONS, ACTION_TYPE_OPTIONS, USAGE_LIMIT_OPTIONS, FUNDING_OPTIONS } from "@/lib/validations/location";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import DealPreviewCard from "@/components/admin/DealPreviewCard";
import SelectAllToggle from "@/components/admin/SelectAllToggle";

const DEAL_TYPES = ["Direct Benefit", "Loyalty Reward", "Spend & Unlock"];

const DAY_LABELS = {
  monday: "Mon",
  tuesday: "Tue",
  wednesday: "Wed",
  thursday: "Thu",
  friday: "Fri",
  saturday: "Sat",
  sunday: "Sun",
};

const DAY_ORDER = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

function formatDays(selected) {
  if (!selected?.length) return "";
  const sorted = [...selected].sort(
    (a, b) => DAY_ORDER.indexOf(a) - DAY_ORDER.indexOf(b),
  );
  const runs = [];
  let run = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const prev = DAY_ORDER.indexOf(sorted[i - 1]);
    const curr = DAY_ORDER.indexOf(sorted[i]);
    if (curr === prev + 1) {
      run.push(sorted[i]);
    } else {
      runs.push(run);
      run = [sorted[i]];
    }
  }
  runs.push(run);
  return runs
    .map((r) =>
      r.length === 1
        ? DAY_LABELS[r[0]]
        : `${DAY_LABELS[r[0]]} – ${DAY_LABELS[r[r.length - 1]]}`,
    )
    .join(", ");
}

function Field({ label, error, hint, children }) {
  return (
    <div className="space-y-1.5">
      {label && <Label>{label}</Label>}
      {children}
      {hint && !error && <p className="text-xs text-muted-fg">{hint}</p>}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function SectionHeader({ number, title }) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-gold text-[10px] font-bold text-black">
        {number}
      </span>
      <p className="text-xs font-semibold uppercase tracking-wide text-charcoal">
        {title}
      </p>
    </div>
  );
}

function BenefitTypeToggle({ value, onChange }) {
  return (
    <div className="inline-flex overflow-hidden rounded-md border border-border">
      {[
        { v: "fixed", label: "€ fixed" },
        { v: "percent", label: "% percent" },
      ].map(({ v, label }) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          className={`cursor-pointer px-3 py-1.5 text-xs font-medium transition-colors ${
            value === v
              ? "bg-gold text-black"
              : "bg-surface text-muted-fg hover:bg-surface-muted"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

// Exported so Business OS's full-page BenefitEditor (admin/src/components/
// business/BenefitEditor.jsx) can reuse the exact same field-defaulting
// logic instead of duplicating it.
export function toFormDefaults(d = {}) {
  return {
    position: d.position,
    deal_type: d.deal_type ?? "",
    funding_source: d.funding_source ?? "location_funded",
    usage_limit_count: d.usage_limit_count ?? "",
    title_en: d.title_en ?? "",
    title_nl: d.title_nl ?? "",
    trigger_moment: d.trigger_moment ?? "",
    valid_when: d.valid_when ?? "",
    valid_days: Array.isArray(d.valid_days) ? d.valid_days : [],
    valid_time_start: (d.valid_time_start ?? "").slice(0, 5),
    valid_time_end: (d.valid_time_end ?? "").slice(0, 5),
    spend_threshold: d.spend_threshold ?? "",
    benefit: d.benefit ?? "",
    benefit_type: d.benefit_type ?? "fixed",
    benefit_value: d.benefit_value ?? "",
    checkpoints: Array.isArray(d.checkpoints) ? d.checkpoints : [],
    description_en: d.description_en ?? "",
    description_nl: d.description_nl ?? "",
    terms: d.terms ?? "",
    start_date: d.start_date ? String(d.start_date).slice(0, 10) : "",
    end_date: d.end_date ? String(d.end_date).slice(0, 10) : "",
    visibility: d.visibility ?? "public",
    action_type: d.action_type ?? "scan",
    usage_limit_type: d.usage_limit_type ?? "once",
    pickup_available: d.pickup_available ?? false,
    delivery_available: d.delivery_available ?? false,
    dine_in_available: d.dine_in_available ?? false,
  };
}

export default function DealForm({
  id,
  defaultValues,
  onSubmit,
  error,
  takenPositions = [],
  location,
  // Business OS's Benefits page hides this — the server auto-assigns the
  // next free 1-3 slot for a partner's own location instead of asking them
  // to pick one (admin/locations/[id] keeps it, since admins place deals
  // in specific physical card slots).
  showPosition = true,
}) {
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(dealSchema),
    defaultValues: toFormDefaults(defaultValues),
  });

  const initUnlockMode =
    Array.isArray(defaultValues?.checkpoints) && defaultValues.checkpoints.length > 0
      ? "tiers"
      : "single";
  const [unlockMode, setUnlockMode] = useState(initUnlockMode);

  function switchUnlockMode(mode) {
    if (mode === "tiers") {
      setValue("benefit_value", "", { shouldValidate: false });
      setValue("benefit", "", { shouldValidate: false });
      setValue("spend_threshold", "", { shouldValidate: false });
    } else {
      setValue("checkpoints", [], { shouldValidate: false });
    }
    setUnlockMode(mode);
  }

  const dealType = watch("deal_type");
  const benefitType = watch("benefit_type") ?? "fixed";
  const validDays = watch("valid_days") ?? [];
  const checkpoints = watch("checkpoints") ?? [];
  const benefitValue = watch("benefit_value");
  const benefit = watch("benefit");
  const titleEn = watch("title_en");
  const validWhen = watch("valid_when");
  const triggerMoment = watch("trigger_moment");
  const descriptionEn = watch("description_en");
  const descriptionNl = watch("description_nl");
  const validTimeStart = watch("valid_time_start");
  const validTimeEnd = watch("valid_time_end");

  const isUnlock = dealType === "Spend & Unlock";
  const actionType = watch("action_type") ?? "scan";
  const usageLimitType = watch("usage_limit_type") ?? "once";
  const isDirectBenefit = dealType === "Direct Benefit";
  const pickupAvailable = watch("pickup_available") ?? false;
  const deliveryAvailable = watch("delivery_available") ?? false;
  const dineInAvailable = watch("dine_in_available") ?? false;

  // A benefit can only offer a fulfilment channel the location itself supports.
  const locationAllowsDineIn = !!location?.dine_in_available;
  const locationAllowsPickup = !!location?.pickup_available;
  const locationAllowsDelivery = !!location?.delivery_available;
  const noFulfilmentChannels = !locationAllowsDineIn && !locationAllowsPickup && !locationAllowsDelivery;

  // Direct Benefit deals are physical-only — force back to Scan if the deal type changes.
  useEffect(() => {
    if (isDirectBenefit && actionType !== "scan") {
      setValue("action_type", "scan", { shouldValidate: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDirectBenefit]);

  // Keep saved data honest — a channel the location no longer offers can't stay
  // "available" on the benefit just because it was set before the location changed.
  useEffect(() => {
    if (!locationAllowsDineIn && dineInAvailable) setValue("dine_in_available", false, { shouldDirty: true });
    if (!locationAllowsPickup && pickupAvailable) setValue("pickup_available", false, { shouldDirty: true });
    if (!locationAllowsDelivery && deliveryAvailable) setValue("delivery_available", false, { shouldDirty: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locationAllowsDineIn, locationAllowsPickup, locationAllowsDelivery]);

  const previewBig = (() => {
    if (benefitValue != null && benefitValue !== "") {
      return benefitType === "percent"
        ? `${benefitValue}%`
        : `€${benefitValue}`;
    }
    return benefit || "";
  })();

  const previewCond = triggerMoment || "";

  const previewValidTime = (() => {
    if (validWhen) return validWhen;
    const parts = [];
    const daysStr = formatDays(validDays);
    if (daysStr) parts.push(daysStr);
    if (validTimeStart || validTimeEnd) {
      parts.push(
        `${(validTimeStart ?? "").slice(0, 5)}–${(validTimeEnd ?? "").slice(0, 5)}`,
      );
    }
    return parts.join(" · ");
  })();

  const toggleDay = (day) => {
    setValue(
      "valid_days",
      validDays.includes(day)
        ? validDays.filter((d) => d !== day)
        : [...validDays, day],
      { shouldValidate: true },
    );
  };

  const addTier = () =>
    setValue("checkpoints", [
      ...checkpoints,
      { amount: "", benefit_type: "percent", benefit_value: "", label: "" },
    ]);
  const updateTier = (i, patch) =>
    setValue(
      "checkpoints",
      checkpoints.map((c, idx) => (idx === i ? { ...c, ...patch } : c)),
      { shouldValidate: true },
    );
  const removeTier = (i) =>
    setValue(
      "checkpoints",
      checkpoints.filter((_, idx) => idx !== i),
      { shouldValidate: true },
    );

  return (
    <form
      id={id}
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="space-y-6"
    >
      {/* Live preview */}
      <div>
        <p className="mb-2 text-xs font-medium text-muted-fg">Preview</p>
        <div className="mx-auto max-w-xs">
          <DealPreviewCard
            dealType={dealType}
            big={previewBig}
            sub={titleEn}
            cond={previewCond}
            validTime={previewValidTime}
            access={descriptionEn || descriptionNl}
            tiers={isUnlock && unlockMode === "tiers" ? checkpoints : undefined}
          />
        </div>
      </div>

      <hr className="border-border" />

      {/* Meta — Position + Deal type + Funding + Visibility */}
      <div className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${showPosition ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
        {showPosition && (
          <Field label="Position (1–3)" error={errors.position?.message}>
            <Select
              defaultValue={String(defaultValues?.position ?? "")}
              onValueChange={(v) => setValue("position", v)}
            >
              <SelectTrigger className="w-full cursor-pointer">
                <SelectValue placeholder="Pick…" />
              </SelectTrigger>
              <SelectContent>
                {[1, 2, 3].map((p) => (
                  <SelectItem
                    key={p}
                    value={String(p)}
                    disabled={
                      takenPositions.includes(p) && p !== defaultValues?.position
                    }
                  >
                    Position {p}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}

        <Field label="Deal type" error={errors.deal_type?.message}>
          <Select
            defaultValue={defaultValues?.deal_type ?? ""}
            onValueChange={(v) => setValue("deal_type", v)}
          >
            <SelectTrigger className="w-full cursor-pointer">
              <SelectValue placeholder="Optional…" />
            </SelectTrigger>
            <SelectContent>
              {DEAL_TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field label="Funding" error={errors.funding_source?.message} hint="Who covers the cost of this benefit.">
          <Select
            defaultValue={defaultValues?.funding_source ?? "location_funded"}
            onValueChange={(v) => setValue("funding_source", v, { shouldValidate: true })}
          >
            <SelectTrigger className="w-full cursor-pointer">
              <SelectValue placeholder="Pick…" />
            </SelectTrigger>
            <SelectContent>
              {FUNDING_OPTIONS.map(({ value, label, hint }) => (
                <SelectItem key={value} value={value}>
                  <span className="flex flex-col">
                    <span>{label}</span>
                    <span className="text-xs font-normal text-muted-fg">{hint}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field
          label="Visibility"
          error={errors.visibility?.message}
          hint="Who can see this deal's details."
        >
          <Select
            defaultValue={defaultValues?.visibility ?? "public"}
            onValueChange={(v) => setValue("visibility", v, { shouldValidate: true })}
          >
            <SelectTrigger className="w-full cursor-pointer">
              <SelectValue placeholder="Pick…" />
            </SelectTrigger>
            <SelectContent>
              {VISIBILITY_OPTIONS.map(({ value, label, hint }) => (
                <SelectItem key={value} value={value}>
                  <span className="flex flex-col">
                    <span>{label}</span>
                    <span className="text-xs font-normal text-muted-fg">{hint}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>

      <Field
        label="Action type"
        error={errors.action_type?.message}
        hint={isDirectBenefit ? "Direct Benefit deals are always redeemed via Scan." : "Which action the customer takes for this benefit."}
      >
        <Select
          value={actionType}
          disabled={isDirectBenefit}
          onValueChange={(v) => setValue("action_type", v, { shouldValidate: true })}
        >
          <SelectTrigger className="w-full cursor-pointer">
            <SelectValue placeholder="Pick…" />
          </SelectTrigger>
          <SelectContent>
            {ACTION_TYPE_OPTIONS.map(({ value, label, hint }) => (
              <SelectItem key={value} value={value} disabled={isDirectBenefit && value !== "scan"}>
                <span className="flex flex-col">
                  <span>{label}</span>
                  <span className="text-xs font-normal text-muted-fg">{hint}</span>
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field
          label="Usage limit (per pass)"
          error={errors.usage_limit_type?.message}
          hint="How often the same pass can claim this deal."
        >
          <Select
            value={usageLimitType}
            onValueChange={(v) => setValue("usage_limit_type", v, { shouldValidate: true })}
          >
            <SelectTrigger className="w-full cursor-pointer">
              <SelectValue placeholder="Pick…" />
            </SelectTrigger>
            <SelectContent>
              {USAGE_LIMIT_OPTIONS.map(({ value, label, hint }) => (
                <SelectItem key={value} value={value}>
                  <span className="flex flex-col">
                    <span>{label}</span>
                    <span className="text-xs font-normal text-muted-fg">{hint}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field
          label="Total uses cap (optional)"
          error={errors.usage_limit_count?.message}
          hint="Across all passes combined. Leave empty for uncapped."
        >
          <Input type="number" min="1" step="1" placeholder="1000" {...register("usage_limit_count")} />
        </Field>
      </div>

      <div className="space-y-3 rounded-lg border border-border bg-surface p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-charcoal">Fulfilment</p>
        <p className="text-xs text-muted-fg">
          How customers can redeem this specific benefit. Only channels enabled on the location
          itself are offered here — edit the location to add more.
        </p>
        {noFulfilmentChannels ? (
          <p className="text-xs text-muted-fg italic">
            This location has no fulfilment channels enabled yet. Edit the location and turn on
            Dine-in, Pickup, or Delivery first.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {locationAllowsDineIn && (
              <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface-muted px-3 py-2">
                <Label className="text-sm font-normal">Dine-in available</Label>
                <Switch
                  checked={dineInAvailable}
                  onCheckedChange={(v) => setValue("dine_in_available", v, { shouldDirty: true })}
                  className="cursor-pointer"
                />
              </div>
            )}
            {locationAllowsPickup && (
              <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface-muted px-3 py-2">
                <Label className="text-sm font-normal">Pickup available</Label>
                <Switch
                  checked={pickupAvailable}
                  onCheckedChange={(v) => setValue("pickup_available", v, { shouldDirty: true })}
                  className="cursor-pointer"
                />
              </div>
            )}
            {locationAllowsDelivery && (
              <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface-muted px-3 py-2">
                <Label className="text-sm font-normal">Delivery available</Label>
                <Switch
                  checked={deliveryAvailable}
                  onCheckedChange={(v) => setValue("delivery_available", v, { shouldDirty: true })}
                  className="cursor-pointer"
                />
              </div>
            )}
          </div>
        )}
      </div>

      <hr className="border-border" />

      {/* ── 1. BENEFIT ────────────────────────────────────────── */}
      <div className="space-y-4">
        <SectionHeader number="1" title="Benefit" />

        {/* Titles */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Title (EN)" error={errors.title_en?.message}>
            <Input
              placeholder="Free coffee on visit"
              {...register("title_en")}
              className={errors.title_en ? "border-destructive" : ""}
            />
          </Field>
          <Field label="Title (NL)" error={errors.title_nl?.message}>
            <Input
              placeholder="Gratis koffie bij bezoek"
              {...register("title_nl")}
              className={errors.title_nl ? "border-destructive" : ""}
            />
          </Field>
        </div>

        {/* Discount / perk — for non-UNLOCK deal types only */}
        {!isUnlock && (
          <div className="rounded-lg border border-border bg-surface p-4 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Benefit type">
                <BenefitTypeToggle
                  value={benefitType}
                  onChange={(v) =>
                    setValue("benefit_type", v, { shouldValidate: true })
                  }
                />
              </Field>
              <Field
                label={benefitType === "percent" ? "Value (%)" : "Value (€)"}
                error={errors.benefit_value?.message}
                hint="The discount amount, e.g. 15"
              >
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder={benefitType === "percent" ? "15" : "5.00"}
                  {...register("benefit_value")}
                />
              </Field>
            </div>
            <Field
              label="Benefit label (optional)"
              error={errors.benefit?.message}
              hint={`For non-numeric perks like "Free dessert". Leave value empty if you use this.`}
            >
              <Input
                placeholder="Free coffee"
                {...register("benefit")}
                className={errors.benefit ? "border-destructive" : ""}
              />
            </Field>
          </div>
        )}

        {/* UNLOCK: mode toggle + single (benefit fields + threshold) or tiers */}
        {isUnlock && (
          <div className="rounded-lg border border-border bg-surface p-4 space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-charcoal">Unlock benefit mode</p>
              <div className="inline-flex overflow-hidden rounded-md border border-border">
                {[
                  { v: "single", label: "Single benefit" },
                  { v: "tiers", label: "Multi-tier" },
                ].map(({ v, label }) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => switchUnlockMode(v)}
                    className={`cursor-pointer px-3 py-1.5 text-xs font-medium transition-colors ${
                      unlockMode === v
                        ? "bg-gold text-black"
                        : "bg-surface text-muted-fg hover:bg-surface-muted"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {unlockMode === "single" ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Benefit type">
                    <BenefitTypeToggle
                      value={benefitType}
                      onChange={(v) =>
                        setValue("benefit_type", v, { shouldValidate: true })
                      }
                    />
                  </Field>
                  <Field
                    label={benefitType === "percent" ? "Value (%)" : "Value (€)"}
                    error={errors.benefit_value?.message}
                    hint="The discount amount, e.g. 15"
                  >
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder={benefitType === "percent" ? "15" : "5.00"}
                      {...register("benefit_value")}
                    />
                  </Field>
                </div>
                <Field
                  label="Benefit label (optional)"
                  error={errors.benefit?.message}
                  hint={`For non-numeric perks like "Free dessert". Leave value empty if you use this.`}
                >
                  <Input
                    placeholder="Free coffee"
                    {...register("benefit")}
                    className={errors.benefit ? "border-destructive" : ""}
                  />
                </Field>
                <Field
                  label="Spend threshold (€)"
                  error={errors.spend_threshold?.message}
                  hint="Customer must spend this amount to unlock the benefit above."
                >
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="50"
                    {...register("spend_threshold")}
                  />
                </Field>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-muted-fg">Each tier has its own spend amount and benefit.</p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="cursor-pointer"
                    onClick={addTier}
                  >
                    <Plus size={13} /> Add tier
                  </Button>
                </div>
                {checkpoints.length === 0 ? (
                  <p className="text-xs text-muted-fg italic">No tiers yet. Add one above.</p>
                ) : (
                  <div className="space-y-2">
                    {checkpoints.map((c, i) => (
                      <div
                        key={i}
                        className="rounded-md border border-border bg-surface-muted p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-muted-fg">
                            Tier {i + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeTier(i)}
                            className="cursor-pointer rounded p-1 text-muted-fg hover:text-destructive"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="Spend € (e.g. 50)"
                            value={c.amount ?? ""}
                            onChange={(e) =>
                              updateTier(i, { amount: e.target.value })
                            }
                          />
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder={
                              c.benefit_type === "percent" ? "Value %" : "Value €"
                            }
                            value={c.benefit_value ?? ""}
                            onChange={(e) =>
                              updateTier(i, { benefit_value: e.target.value })
                            }
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <BenefitTypeToggle
                            value={c.benefit_type ?? "fixed"}
                            onChange={(v) => updateTier(i, { benefit_type: v })}
                          />
                          <Input
                            className="flex-1"
                            placeholder="Label (e.g. Free wine)"
                            value={c.label ?? ""}
                            onChange={(e) =>
                              updateTier(i, { label: e.target.value })
                            }
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <hr className="border-border" />

      {/* ── 2. CONDITION ──────────────────────────────────────── */}
      <div className="space-y-4">
        <SectionHeader number="2" title="Condition" />

        <Field
          label="Trigger moment"
          error={errors.trigger_moment?.message}
          hint="What the customer needs to do to claim this deal."
        >
          <Input
            placeholder={
              dealType === "LOYALTY"
                ? "Order directly by phone"
                : "Show active pass at counter"
            }
            {...register("trigger_moment")}
          />
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Description (EN)">
            <textarea
              rows={2}
              {...register("description_en")}
              placeholder="Show your active pass…"
              className="w-full resize-y rounded-md border border-border px-3 py-2 text-sm text-charcoal outline-none focus:ring-2 focus:ring-ring/30 bg-surface"
            />
          </Field>
          <Field label="Description (NL)">
            <textarea
              rows={2}
              {...register("description_nl")}
              placeholder="Laat je actieve pas zien…"
              className="w-full resize-y rounded-md border border-border px-3 py-2 text-sm text-charcoal outline-none focus:ring-2 focus:ring-ring/30 bg-surface"
            />
          </Field>
        </div>

        <Field
          label="Terms & conditions"
          error={errors.terms?.message}
          hint="Optional fine print shown to customers and vendors, e.g. “Not combinable with other offers”."
        >
          <textarea
            rows={2}
            {...register("terms")}
            placeholder="Not combinable with other offers"
            className="w-full resize-y rounded-md border border-border px-3 py-2 text-sm text-charcoal outline-none focus:ring-2 focus:ring-ring/30 bg-surface"
          />
        </Field>
      </div>

      <hr className="border-border" />

      {/* ── 3. VALID MOMENT ───────────────────────────────────── */}
      <div className="space-y-4">
        <SectionHeader number="3" title="Valid moment" />

        <div className="rounded-lg border border-border bg-surface p-4 space-y-4">
          <Field hint={`Leave all unselected for "any day".`}>
            <div className="flex items-center gap-2">
              <Label>Valid days</Label>
              <SelectAllToggle
                allSelected={WEEKDAYS.every((day) => validDays.includes(day))}
                onChange={(on) => setValue("valid_days", on ? [...WEEKDAYS] : [], { shouldValidate: true })}
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((day) => (
                <button
                  key={day}
                  type="button"
                  onClick={() => toggleDay(day)}
                  className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                    validDays.includes(day)
                      ? "border-gold bg-gold/15 text-gold"
                      : "border-border bg-surface text-muted-fg hover:bg-surface-muted"
                  }`}
                >
                  {DAY_LABELS[day]}
                </button>
              ))}
            </div>
          </Field>

          <div className="grid grid-cols-2 gap-4">
            <Field label="From (time)">
              <Input
                type="time"
                {...register("valid_time_start", {
                  onChange: (e) => {
                    const value = e.target.value;
                    if (value && validTimeEnd && validTimeEnd <= value) {
                      setValue("valid_time_end", "", { shouldValidate: true });
                    }
                  },
                })}
              />
            </Field>
            <Field label="To (time)" error={errors.valid_time_end?.message}>
              <Input
                type="time"
                min={validTimeStart || undefined}
                disabled={!validTimeStart}
                {...register("valid_time_end")}
              />
            </Field>
          </div>

          <Field
            label="Display text (optional)"
            hint={`Free-text shown to customers, e.g. "Every Tue–Thu, 17:00–22:00" or "Anytime".`}
          >
            <Input placeholder="Anytime" {...register("valid_when")} />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Field label="Start date (optional)" hint="Hidden before this date.">
            <Input type="date" {...register("start_date")} />
          </Field>
          <Field label="End date (optional)" hint="Hidden after this date.">
            <Input type="date" {...register("end_date")} />
          </Field>
        </div>
      </div>

      {error && (
        <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
