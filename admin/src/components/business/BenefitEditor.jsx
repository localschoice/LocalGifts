"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2, Loader2 } from "lucide-react";
import { dealSchema, WEEKDAYS, VISIBILITY_OPTIONS, ACTION_TYPE_OPTIONS, USAGE_LIMIT_OPTIONS, FUNDING_OPTIONS } from "@/lib/validations/location";
import { toFormDefaults } from "@/components/forms/DealForm";
import { useCreateBenefit, useUpdateBenefit } from "@/hooks/useBusiness";
import PageHeader from "@/components/admin/PageHeader";
import DealPreviewCard from "@/components/admin/DealPreviewCard";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const FORM_ID = "benefit-editor-form";

// Friendly labels for deal_type on this page only — the underlying value
// stored is unchanged ("Direct Benefit" / "Loyalty Reward" / "Spend & Unlock"),
// same as BenefitsTable's TYPE_LABELS on the list page.
const DEAL_TYPE_OPTIONS = [
  { value: "Direct Benefit", label: "INSTANT", hint: "Redeemed immediately at the counter" },
  { value: "Loyalty Reward", label: "LOYALTY", hint: "Earned through repeat visits" },
  { value: "Spend & Unlock", label: "UNLOCK", hint: "Unlocked once a spend threshold is met" },
];

const DAY_LABELS = {
  monday: "Mon", tuesday: "Tue", wednesday: "Wed", thursday: "Thu",
  friday: "Fri", saturday: "Sat", sunday: "Sun",
};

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

// A visibly-secondary field beneath a primary EN input — keeps the required
// NL translation editable without turning the mock's single "Title"/"Short
// description" field into a side-by-side EN/NL pair.
function SecondaryField({ label, error, children }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs font-normal text-muted-fg">{label}</Label>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function SidebarPanel({ title, children }) {
  return (
    <div className="space-y-3 rounded-lg border border-border bg-surface p-4">
      <p className="text-sm font-semibold text-charcoal">{title}</p>
      {children}
    </div>
  );
}

function InfoBanner({ label, children }) {
  return (
    <div className="rounded-lg border border-gold/30 bg-gold/5 px-4 py-3 text-sm text-muted-fg">
      <span className="font-semibold text-gold">{label}:</span> {children}
    </div>
  );
}

function BenefitTypeToggle({ value, onChange }) {
  return (
    <div className="inline-flex overflow-hidden rounded-md border border-border">
      {[{ v: "fixed", label: "€ fixed" }, { v: "percent", label: "% percent" }].map(({ v, label }) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          className={`cursor-pointer px-3 py-1.5 text-xs font-medium transition-colors ${
            value === v ? "bg-gold text-black" : "bg-surface text-muted-fg hover:bg-surface-muted"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

// Business OS's full-page Benefit editor — replaces the admin-style
// FormDialog + DealForm modal for partners only (admin/locations/[id]
// keeps that modal exactly as-is). Same underlying `deals` row, same
// dealSchema/API — just a different page layout: tabs (Basic/Conditions/
// Schedule/Limits/Preview) + a right sidebar (Channel scope, Money
// handling, Save/Cancel) + two static info banners, matching the mock.
export default function BenefitEditor({ mode, locationId, location, benefit }) {
  const router = useRouter();
  const isEdit = mode === "edit";
  const createBenefit = useCreateBenefit();
  const updateBenefit = useUpdateBenefit();
  const [formError, setFormError] = useState("");
  const [activeTab, setActiveTab] = useState("basic");

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(dealSchema),
    defaultValues: toFormDefaults(benefit),
  });

  const initUnlockMode = Array.isArray(benefit?.checkpoints) && benefit.checkpoints.length > 0 ? "tiers" : "single";
  const [unlockMode, setUnlockMode] = useState(initUnlockMode);

  function switchUnlockMode(nextMode) {
    if (nextMode === "tiers") {
      setValue("benefit_value", "", { shouldValidate: false });
      setValue("benefit", "", { shouldValidate: false });
      setValue("spend_threshold", "", { shouldValidate: false });
    } else {
      setValue("checkpoints", [], { shouldValidate: false });
    }
    setUnlockMode(nextMode);
  }

  const dealType = watch("deal_type");
  const fundingSource = watch("funding_source") ?? "location_funded";
  const benefitType = watch("benefit_type") ?? "fixed";
  const benefitValue = watch("benefit_value");
  const benefitLabel = watch("benefit");
  const titleEn = watch("title_en");
  const descriptionEn = watch("description_en");
  const descriptionNl = watch("description_nl");
  const triggerMoment = watch("trigger_moment");
  const validWhen = watch("valid_when");
  const validDays = watch("valid_days") ?? [];
  const validTimeStart = watch("valid_time_start");
  const validTimeEnd = watch("valid_time_end");
  const checkpoints = watch("checkpoints") ?? [];
  const actionType = watch("action_type") ?? "scan";
  const usageLimitType = watch("usage_limit_type") ?? "once";
  const pickupAvailable = watch("pickup_available") ?? false;
  const deliveryAvailable = watch("delivery_available") ?? false;
  const dineInAvailable = watch("dine_in_available") ?? false;

  const isUnlock = dealType === "Spend & Unlock";
  const isDirectBenefit = dealType === "Direct Benefit";

  const locationAllowsDineIn = !!location?.dine_in_available;
  const locationAllowsPickup = !!location?.pickup_available;
  const locationAllowsDelivery = !!location?.delivery_available;
  const noFulfilmentChannels = !locationAllowsDineIn && !locationAllowsPickup && !locationAllowsDelivery;

  useEffect(() => {
    if (isDirectBenefit && actionType !== "scan") {
      setValue("action_type", "scan", { shouldValidate: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDirectBenefit]);

  useEffect(() => {
    if (!locationAllowsDineIn && dineInAvailable) setValue("dine_in_available", false, { shouldDirty: true });
    if (!locationAllowsPickup && pickupAvailable) setValue("pickup_available", false, { shouldDirty: true });
    if (!locationAllowsDelivery && deliveryAvailable) setValue("delivery_available", false, { shouldDirty: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locationAllowsDineIn, locationAllowsPickup, locationAllowsDelivery]);

  const toggleDay = (day) => {
    setValue("valid_days", validDays.includes(day) ? validDays.filter((d) => d !== day) : [...validDays, day], {
      shouldValidate: true,
    });
  };

  const addTier = () =>
    setValue("checkpoints", [...checkpoints, { amount: "", benefit_type: "percent", benefit_value: "", label: "" }]);
  const updateTier = (i, patch) =>
    setValue("checkpoints", checkpoints.map((c, idx) => (idx === i ? { ...c, ...patch } : c)), { shouldValidate: true });
  const removeTier = (i) =>
    setValue("checkpoints", checkpoints.filter((_, idx) => idx !== i), { shouldValidate: true });

  const previewBig = (() => {
    if (benefitValue != null && benefitValue !== "") {
      return benefitType === "percent" ? `${benefitValue}%` : `€${benefitValue}`;
    }
    return benefitLabel || "";
  })();

  const goBack = () => router.push("/business/benefits");

  const isSaving = createBenefit.isPending || updateBenefit.isPending;

  const onSubmit = async (values) => {
    setFormError("");
    try {
      if (isEdit) {
        await updateBenefit.mutateAsync({ locationId, dealId: benefit.id, data: values });
      } else {
        await createBenefit.mutateAsync({ locationId, data: values });
      }
      goBack();
    } catch (err) {
      setFormError(err.data?.error ?? err.message ?? "Failed to save benefit.");
    }
  };

  return (
    <>
      <PageHeader
        title={isEdit ? "Edit Benefit" : "Create Benefit"}
        description="Funding, channels and conditions"
      />

      <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4 p-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_360px]">
          {/* Left — tabbed form card */}
          <div className="rounded-lg border border-border bg-surface p-5">
            <Tabs value={activeTab} onValueChange={setActiveTab}>
              <TabsList variant="line">
                <TabsTrigger value="basic" className="cursor-pointer">Basic</TabsTrigger>
                <TabsTrigger value="conditions" className="cursor-pointer">Conditions</TabsTrigger>
                <TabsTrigger value="schedule" className="cursor-pointer">Schedule</TabsTrigger>
                <TabsTrigger value="limits" className="cursor-pointer">Limits</TabsTrigger>
                <TabsTrigger value="preview" className="cursor-pointer">Preview</TabsTrigger>
              </TabsList>

              {/* ── Basic ────────────────────────────────────────── */}
              <TabsContent value="basic" className="mt-5 space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Benefit type" error={errors.deal_type?.message}>
                    <Select
                      defaultValue={benefit?.deal_type ?? ""}
                      onValueChange={(v) => setValue("deal_type", v, { shouldValidate: true })}
                    >
                      <SelectTrigger className="w-full cursor-pointer">
                        <SelectValue placeholder="Pick…" />
                      </SelectTrigger>
                      <SelectContent>
                        {DEAL_TYPE_OPTIONS.map(({ value, label, hint }) => (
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

                  <Field label="Funding source" error={errors.funding_source?.message}>
                    <Select
                      defaultValue={benefit?.funding_source ?? "location_funded"}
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
                </div>

                <div className="space-y-2">
                  <Field label="Title" error={errors.title_en?.message}>
                    <Input placeholder="Free Coffee" {...register("title_en")} className={errors.title_en ? "border-destructive" : ""} />
                  </Field>
                  <SecondaryField label="Title (Dutch)" error={errors.title_nl?.message}>
                    <Input placeholder="Gratis koffie" {...register("title_nl")} />
                  </SecondaryField>
                </div>

                {!isUnlock && (
                  <div className="space-y-3">
                    <Field label="Reward" error={errors.benefit?.message} hint='Shown to customers, e.g. "One free regular coffee".'>
                      <Input placeholder="One free regular coffee" {...register("benefit")} className={errors.benefit ? "border-destructive" : ""} />
                    </Field>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <Field label="Reward type">
                        <BenefitTypeToggle value={benefitType} onChange={(v) => setValue("benefit_type", v, { shouldValidate: true })} />
                      </Field>
                      <Field label={benefitType === "percent" ? "Value (%)" : "Value (€)"} error={errors.benefit_value?.message}>
                        <Input type="number" step="0.01" min="0" placeholder={benefitType === "percent" ? "15" : "5.00"} {...register("benefit_value")} />
                      </Field>
                    </div>
                  </div>
                )}

                {isUnlock && (
                  <p className="rounded-md border border-border bg-surface-muted px-3 py-2 text-xs text-muted-fg">
                    This is an Unlock benefit — set its reward and spend tiers on the <strong>Conditions</strong> tab.
                  </p>
                )}

                <div className="space-y-2">
                  <Field label="Short description" error={errors.description_en?.message}>
                    <textarea
                      rows={2}
                      {...register("description_en")}
                      placeholder="Use this Benefit with a qualifying order or at the Location."
                      className="w-full resize-y rounded-md border border-border bg-surface px-3 py-2 text-sm text-charcoal outline-none focus:ring-2 focus:ring-ring/30"
                    />
                  </Field>
                  <SecondaryField label="Short description (Dutch)">
                    <textarea
                      rows={2}
                      {...register("description_nl")}
                      placeholder="Gebruik deze Benefit bij een geldige bestelling of op de Locatie."
                      className="w-full resize-y rounded-md border border-border bg-surface px-3 py-2 text-sm text-charcoal outline-none focus:ring-2 focus:ring-ring/30"
                    />
                  </SecondaryField>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Minimum spend" error={errors.spend_threshold?.message} hint="Optional order minimum, in €.">
                    <Input type="number" step="0.01" min="0" placeholder="15.00" {...register("spend_threshold")} />
                  </Field>
                  <Field label="Uses per member" error={errors.usage_limit_type?.message}>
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
                </div>
              </TabsContent>

              {/* ── Conditions ───────────────────────────────────── */}
              <TabsContent value="conditions" className="mt-5 space-y-4">
                <Field
                  label="Trigger moment"
                  error={errors.trigger_moment?.message}
                  hint="What the customer needs to do to claim this benefit."
                >
                  <Input placeholder="Show active pass at counter" {...register("trigger_moment")} />
                </Field>

                <Field
                  label="Action type"
                  error={errors.action_type?.message}
                  hint={isDirectBenefit ? "Instant benefits are always redeemed via Scan." : "Which action the customer takes for this benefit."}
                >
                  <Select value={actionType} disabled={isDirectBenefit} onValueChange={(v) => setValue("action_type", v, { shouldValidate: true })}>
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

                <Field label="Visibility" error={errors.visibility?.message} hint="Who can see this benefit's details.">
                  <Select
                    defaultValue={benefit?.visibility ?? "public"}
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

                {isUnlock && (
                  <div className="space-y-3 rounded-lg border border-border bg-surface-muted p-4">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-medium text-charcoal">Unlock benefit mode</p>
                      <div className="inline-flex overflow-hidden rounded-md border border-border">
                        {[{ v: "single", label: "Single benefit" }, { v: "tiers", label: "Multi-tier" }].map(({ v, label }) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => switchUnlockMode(v)}
                            className={`cursor-pointer px-3 py-1.5 text-xs font-medium transition-colors ${
                              unlockMode === v ? "bg-gold text-black" : "bg-surface text-muted-fg hover:bg-surface-muted"
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {unlockMode === "single" ? (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                          <Field label="Reward type">
                            <BenefitTypeToggle value={benefitType} onChange={(v) => setValue("benefit_type", v, { shouldValidate: true })} />
                          </Field>
                          <Field label={benefitType === "percent" ? "Value (%)" : "Value (€)"} error={errors.benefit_value?.message}>
                            <Input type="number" step="0.01" min="0" placeholder={benefitType === "percent" ? "15" : "5.00"} {...register("benefit_value")} />
                          </Field>
                        </div>
                        <Field label="Reward" error={errors.benefit?.message}>
                          <Input placeholder="Free coffee" {...register("benefit")} className={errors.benefit ? "border-destructive" : ""} />
                        </Field>
                        <Field
                          label="Spend threshold (€)"
                          error={errors.spend_threshold?.message}
                          hint="Customer must spend this amount to unlock the reward above."
                        >
                          <Input type="number" step="0.01" min="0" placeholder="50" {...register("spend_threshold")} />
                        </Field>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <p className="text-xs text-muted-fg">Each tier has its own spend amount and reward.</p>
                          <Button type="button" size="sm" variant="outline" className="cursor-pointer" onClick={addTier}>
                            <Plus size={13} /> Add tier
                          </Button>
                        </div>
                        {checkpoints.length === 0 ? (
                          <p className="text-xs italic text-muted-fg">No tiers yet. Add one above.</p>
                        ) : (
                          <div className="space-y-2">
                            {checkpoints.map((c, i) => (
                              <div key={i} className="space-y-2 rounded-md border border-border bg-surface p-3">
                                <div className="flex items-center justify-between">
                                  <span className="text-xs font-medium text-muted-fg">Tier {i + 1}</span>
                                  <button type="button" onClick={() => removeTier(i)} className="cursor-pointer rounded p-1 text-muted-fg hover:text-destructive">
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                  <Input type="number" step="0.01" min="0" placeholder="Spend € (e.g. 50)" value={c.amount ?? ""} onChange={(e) => updateTier(i, { amount: e.target.value })} />
                                  <Input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    placeholder={c.benefit_type === "percent" ? "Value %" : "Value €"}
                                    value={c.benefit_value ?? ""}
                                    onChange={(e) => updateTier(i, { benefit_value: e.target.value })}
                                  />
                                </div>
                                <div className="flex items-center gap-2">
                                  <BenefitTypeToggle value={c.benefit_type ?? "fixed"} onChange={(v) => updateTier(i, { benefit_type: v })} />
                                  <Input className="flex-1" placeholder="Label (e.g. Free wine)" value={c.label ?? ""} onChange={(e) => updateTier(i, { label: e.target.value })} />
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <Field
                  label="Terms & conditions"
                  error={errors.terms?.message}
                  hint='Optional fine print, e.g. "Not combinable with other offers".'
                >
                  <textarea
                    rows={2}
                    {...register("terms")}
                    placeholder="Not combinable with other offers"
                    className="w-full resize-y rounded-md border border-border bg-surface px-3 py-2 text-sm text-charcoal outline-none focus:ring-2 focus:ring-ring/30"
                  />
                </Field>
              </TabsContent>

              {/* ── Schedule ─────────────────────────────────────── */}
              <TabsContent value="schedule" className="mt-5 space-y-4">
                <Field label="Valid days" hint='Leave all unselected for "any day".'>
                  <div className="flex flex-wrap gap-1.5">
                    {WEEKDAYS.map((day) => (
                      <button
                        key={day}
                        type="button"
                        onClick={() => toggleDay(day)}
                        className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                          validDays.includes(day) ? "border-gold bg-gold/15 text-gold" : "border-border bg-surface text-muted-fg hover:bg-surface-muted"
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
                    <Input type="time" min={validTimeStart || undefined} disabled={!validTimeStart} {...register("valid_time_end")} />
                  </Field>
                </div>

                <Field label="Display text (optional)" hint='Free-text shown to customers, e.g. "Every Tue–Thu, 17:00–22:00" or "Anytime".'>
                  <Input placeholder="Anytime" {...register("valid_when")} />
                </Field>

                <div className="grid grid-cols-2 gap-4">
                  <Field label="Start date (optional)" hint="Hidden before this date.">
                    <Input type="date" {...register("start_date")} />
                  </Field>
                  <Field label="End date (optional)" hint="Hidden after this date.">
                    <Input type="date" {...register("end_date")} />
                  </Field>
                </div>
              </TabsContent>

              {/* ── Limits ───────────────────────────────────────── */}
              <TabsContent value="limits" className="mt-5 space-y-4">
                <Field
                  label="Total uses cap (optional)"
                  error={errors.usage_limit_count?.message}
                  hint="Across all passes combined. Leave empty for uncapped."
                >
                  <Input type="number" min="1" step="1" placeholder="1000" {...register("usage_limit_count")} />
                </Field>
                {isEdit && (
                  <p className="text-xs text-muted-fg">
                    Used so far: <span className="font-medium text-charcoal">{benefit?.uses_count ?? 0}</span>
                  </p>
                )}
              </TabsContent>

              {/* ── Preview ──────────────────────────────────────── */}
              <TabsContent value="preview" className="mt-5">
                <div className="mx-auto max-w-xs">
                  <DealPreviewCard
                    dealType={dealType}
                    big={previewBig}
                    sub={titleEn}
                    cond={triggerMoment || ""}
                    validTime={validWhen || ""}
                    access={descriptionEn || descriptionNl}
                    tiers={isUnlock && unlockMode === "tiers" ? checkpoints : undefined}
                  />
                </div>
              </TabsContent>
            </Tabs>
          </div>

          {/* Right — Channel scope, Money handling, actions */}
          <div className="space-y-4">
            <SidebarPanel title="Channel scope">
              {noFulfilmentChannels ? (
                <p className="text-xs italic text-muted-fg">
                  This location has no fulfilment channels enabled yet. Edit the location and turn on
                  Dine-in, Pickup, or Delivery first.
                </p>
              ) : (
                <div className="space-y-2">
                  {locationAllowsDineIn && (
                    <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface-muted px-3 py-2">
                      <Label className="text-sm font-normal">Physical QR Claim</Label>
                      <Switch checked={dineInAvailable} onCheckedChange={(v) => setValue("dine_in_available", v, { shouldDirty: true })} className="cursor-pointer" />
                    </div>
                  )}
                  {locationAllowsPickup && (
                    <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface-muted px-3 py-2">
                      <Label className="text-sm font-normal">Pickup</Label>
                      <Switch checked={pickupAvailable} onCheckedChange={(v) => setValue("pickup_available", v, { shouldDirty: true })} className="cursor-pointer" />
                    </div>
                  )}
                  {locationAllowsDelivery && (
                    <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface-muted px-3 py-2">
                      <Label className="text-sm font-normal">Delivery</Label>
                      <Switch checked={deliveryAvailable} onCheckedChange={(v) => setValue("delivery_available", v, { shouldDirty: true })} className="cursor-pointer" />
                    </div>
                  )}
                </div>
              )}
            </SidebarPanel>

            <SidebarPanel title="Money handling">
              <p className="text-xs leading-relaxed text-muted-fg">
                Location-funded Benefits are already reflected in the customer-paid amount and are never
                deducted again. LC-funded Benefits create an LC reimbursement after completion.
                {fundingSource === "lc_funded"
                  ? " This benefit is LC-funded — an LC reimbursement will be created after each completed use."
                  : " This benefit is location-funded — no reimbursement is created."}
              </p>
            </SidebarPanel>

            {formError && (
              <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{formError}</p>
            )}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" className="cursor-pointer" onClick={goBack}>
                Cancel
              </Button>
              <Button type="submit" form={FORM_ID} disabled={isSaving} className="cursor-pointer bg-gold text-black hover:bg-gold-hover">
                {isSaving ? <Loader2 size={14} className="animate-spin" /> : "Save Benefit"}
              </Button>
            </div>
          </div>
        </div>

        <InfoBanner label="Relationship rule">
          Raw status levels are not exposed to the Location. Any relationship-gated eligibility is
          configured by LOCALS CHOICE Admin.
        </InfoBanner>
        <InfoBanner label="Discount basis">
          A percentage order Benefit applies only to eligible item lines, excluding packaging and
          delivery. Round once at order level to euro cents.
        </InfoBanner>
      </form>
    </>
  );
}
