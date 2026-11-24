"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import {
  lgGiftSchema, toFormDefaults, toSubmitPayload,
  GIFT_TYPES, GIFT_CATEGORIES, GIFT_TYPE_LABELS, GIFT_CATEGORY_LABELS,
} from "@/lib/validations/lgGift";
import { useCreateLgGift, useUpdateLgGift } from "@/hooks/useBusiness";
import PageHeader from "@/components/admin/PageHeader";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const FORM_ID = "lg-gift-editor-form";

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

function SecondaryField({ label, error, children }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs font-normal text-muted-fg">{label}</Label>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function GiftTypeToggle({ value, onChange, disabled }) {
  return (
    <div className="inline-flex overflow-hidden rounded-md border border-border">
      {GIFT_TYPES.map((t) => (
        <button
          key={t}
          type="button"
          disabled={disabled}
          onClick={() => onChange(t)}
          className={`cursor-pointer px-4 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
            value === t ? "bg-gold text-black" : "bg-surface text-muted-fg hover:bg-surface-muted"
          }`}
        >
          {GIFT_TYPE_LABELS[t]}
        </button>
      ))}
    </div>
  );
}

// Business OS's Localgifts editor — one page (no wizard/tabs, matching the
// existing codebase convention of a single-page form with RHF+zod; LG has
// far fewer fields than Benefits/Offers so tabs would be overkill). Type →
// Value/Offer → Price → Validity → Limit → Preview happens inline rather
// than as literal wizard steps — the brief's "short wizard" describes field
// order, not a step-by-step UI (see BACKEND/LOCALGIFTS_PLAN.md §5.5).
export default function LgGiftEditor({ mode, locationId, gift }) {
  const router = useRouter();
  const isEdit = mode === "edit";
  const createGift = useCreateLgGift();
  const updateGift = useUpdateLgGift();
  const [formError, setFormError] = useState("");

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(lgGiftSchema),
    defaultValues: toFormDefaults(gift),
  });

  const type = watch("type");
  const isPublished = gift?.status === "published";

  const goBack = () => router.push("/business/lg");
  const isSaving = createGift.isPending || updateGift.isPending;

  const onSubmit = async (values) => {
    setFormError("");
    const payload = toSubmitPayload(values);
    try {
      if (isEdit) {
        await updateGift.mutateAsync({ locationId, giftId: gift.id, data: payload });
      } else {
        await createGift.mutateAsync({ locationId, data: payload });
      }
      goBack();
    } catch (err) {
      setFormError(err.data?.error ?? err.message ?? "Failed to save gift.");
    }
  };

  return (
    <>
      <PageHeader
        title={isEdit ? "Edit Gift" : "Create Gift"}
        description="Type, price, validity and limits"
      />

      <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4 p-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
          {/* Left — form fields */}
          <div className="space-y-5 rounded-lg border border-border bg-surface p-5">
            <Field label="Type" error={errors.type?.message}>
              <GiftTypeToggle value={type} onChange={(v) => setValue("type", v, { shouldValidate: true, shouldDirty: true })} disabled={isEdit && isPublished} />
              {isEdit && isPublished && <p className="text-xs text-muted-fg">Type can&apos;t change once a gift has sales — duplicate it instead.</p>}
            </Field>

            <Field label="Category" error={errors.category?.message}>
              <Select
                defaultValue={gift?.category ?? undefined}
                onValueChange={(v) => setValue("category", v, { shouldValidate: true, shouldDirty: true })}
              >
                <SelectTrigger className="cursor-pointer"><SelectValue placeholder="Choose a category" /></SelectTrigger>
                <SelectContent>
                  {GIFT_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{GIFT_CATEGORY_LABELS[c]}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>

            <Field label="Title (English)" error={errors.title_en?.message}>
              <Input {...register("title_en")} placeholder="e.g. Dinner for Two" />
            </Field>
            <SecondaryField label="Titel (Nederlands)" error={errors.title_nl?.message}>
              <Input {...register("title_nl")} placeholder="bijv. Diner voor Twee" />
            </SecondaryField>

            <Field label="Description (English)">
              <Textarea {...register("description_en")} rows={3} placeholder="What makes this gift worth giving?" />
            </Field>
            <SecondaryField label="Beschrijving (Nederlands)">
              <Textarea {...register("description_nl")} rows={3} />
            </SecondaryField>

            <div className="grid grid-cols-2 gap-4">
              <Field label="Price (€)" error={errors.price_cents?.message} hint="What the buyer pays">
                <Input type="number" step="0.01" min="0" {...register("price_cents")} placeholder="40.00" />
              </Field>
              {type === "value" && (
                <Field label="Value (€)" error={errors.value_cents?.message} hint="Credit the recipient gets">
                  <Input type="number" step="0.01" min="0" {...register("value_cents")} placeholder="50.00" />
                </Field>
              )}
            </div>

            {type === "offer" && (
              <>
                <Field label="Conditions (English)">
                  <Textarea {...register("offer_conditions_en")} rows={2} placeholder="e.g. Excl. drinks" />
                </Field>
                <SecondaryField label="Voorwaarden (Nederlands)">
                  <Textarea {...register("offer_conditions_nl")} rows={2} />
                </SecondaryField>
              </>
            )}

            <div className="grid grid-cols-2 gap-4">
              <Field label="Validity (days)" error={errors.validity_days?.message} hint="From delivery until it expires">
                <Input type="number" min="1" {...register("validity_days")} placeholder="90" />
              </Field>
              <Field label="Quantity limit" error={errors.quantity_limit?.message} hint="Leave blank for unlimited">
                <Input type="number" min="1" {...register("quantity_limit")} placeholder="—" />
              </Field>
            </div>

            <Field label="End date" error={errors.end_date?.message} hint="Optional hard cutoff for purchases">
              <Input type="date" {...register("end_date")} />
            </Field>
          </div>

          {/* Right — preview + actions. Sticky on large screens so it stays
              visible while the (taller) left form column scrolls; top offset
              clears PageHeader's own sticky bar. self-start keeps it from
              stretching to the grid row's full height, which would break
              position: sticky. */}
          <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
            <div className="rounded-lg border border-border bg-surface p-4">
              <p className="mb-2 text-sm font-semibold text-charcoal">Preview</p>
              <div className="rounded-lg border border-dashed border-border p-4 text-sm">
                <p className="font-medium text-charcoal">{watch("title_en") || "Gift title"}</p>
                <p className="mt-1 text-xs text-muted-fg">{watch("description_en") || "Description…"}</p>
                <p className="mt-2 font-semibold text-gold">
                  €{watch("price_cents") || "0.00"}
                  {type === "value" && watch("value_cents") ? ` → €${watch("value_cents")} value` : ""}
                </p>
              </div>
            </div>

            {formError && (
              <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{formError}</p>
            )}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" className="cursor-pointer" onClick={goBack}>
                Cancel
              </Button>
              <Button type="submit" form={FORM_ID} disabled={isSaving} className="cursor-pointer bg-gold text-black hover:bg-gold-hover">
                {isSaving ? <Loader2 size={14} className="animate-spin" /> : "Save Gift"}
              </Button>
            </div>

            <p className="text-xs text-muted-fg">
              New gifts save as a draft. Publish from the Manage list once you&apos;re ready to sell it.
            </p>
          </div>
        </div>
      </form>
    </>
  );
}
