"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2, X, ImagePlus, Loader2 } from "lucide-react";
import { offerSchema } from "@/lib/validations/offer";
import { useUploadOfferImage, useDeleteOfferImage } from "@/hooks/useBusiness";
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

function SelectionTypeToggle({ value, onChange }) {
  return (
    <div className="inline-flex overflow-hidden rounded-md border border-border">
      {[
        { v: "single", label: "Single choice" },
        { v: "multiple", label: "Multiple choice" },
      ].map(({ v, label }) => (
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

function TagInput({ tags, onChange }) {
  const [draft, setDraft] = useState("");

  const addTag = () => {
    const v = draft.trim();
    if (v && !tags.includes(v)) onChange([...tags, v]);
    setDraft("");
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {tags.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 rounded-full border border-gold/40 bg-gold/10 px-2.5 py-1 text-xs font-medium text-gold"
          >
            {tag}
            <button
              type="button"
              onClick={() => onChange(tags.filter((t) => t !== tag))}
              className="cursor-pointer text-gold hover:text-gold-hover"
            >
              <X size={11} />
            </button>
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <Input
          placeholder="e.g. gluten, vegetarian"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addTag();
            }
          }}
        />
        <Button type="button" variant="outline" size="sm" className="cursor-pointer shrink-0" onClick={addTag}>
          <Plus size={13} /> Add
        </Button>
      </div>
    </div>
  );
}

function toFormDefaults(o = {}) {
  return {
    main_category_id: o.main_category_id ?? o.main_category?.id ?? "",
    category_id: o.category_id ?? "",
    name_nl: o.name_nl ?? "",
    name_en: o.name_en ?? "",
    description_nl: o.description_nl ?? "",
    description_en: o.description_en ?? "",
    price: o.price ?? "",
    duration_minutes: o.duration_minutes ?? "",
    allergen_tags: Array.isArray(o.allergen_tags) ? o.allergen_tags : [],
    orderable: o.orderable ?? false,
    pickup_available: o.pickup_available ?? false,
    delivery_available: o.delivery_available ?? false,
    dine_in_available: o.dine_in_available ?? false,
    live_availability_enabled: o.live_availability_enabled ?? false,
    featured: o.featured ?? false,
    option_groups: Array.isArray(o.option_groups)
      ? o.option_groups.map((g) => ({
          name_nl: g.name_nl ?? "",
          name_en: g.name_en ?? "",
          selection_type: g.selection_type ?? "single",
          is_required: g.is_required ?? false,
          options: (g.options ?? []).map((opt) => ({
            name_nl: opt.name_nl ?? "",
            name_en: opt.name_en ?? "",
            description_nl: opt.description_nl ?? "",
            description_en: opt.description_en ?? "",
            price_delta: opt.price_delta ?? 0,
            is_default: opt.is_default ?? false,
          })),
        }))
      : [],
  };
}

export default function OfferForm({
  id,
  locationId,
  defaultValues,
  categories = [],
  mainCategories = [],
  onSubmit,
  error,
}) {
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(offerSchema),
    defaultValues: toFormDefaults(defaultValues),
  });

  const [tab, setTab] = useState("basic");

  const offerId = defaultValues?.id ?? null;
  const [imageUrl, setImageUrl] = useState(defaultValues?.images?.[0] ?? null);
  const [imageError, setImageError] = useState("");
  const uploadImage = useUploadOfferImage();
  const deleteImage = useDeleteOfferImage();

  const handleImageChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageError("");
    try {
      const res = await uploadImage.mutateAsync({ locationId, offerId, file });
      setImageUrl(res.url);
    } catch (err) {
      setImageError(err.data?.error ?? err.message ?? "Failed to upload image.");
    }
    e.target.value = "";
  };

  const handleDeleteImage = async () => {
    await deleteImage.mutateAsync({ locationId, offerId });
    setImageUrl(null);
  };

  const mainCategoryId = watch("main_category_id");
  const categoryId = watch("category_id");
  const allergenTags = watch("allergen_tags") ?? [];
  const optionGroups = watch("option_groups") ?? [];
  const orderable = watch("orderable") ?? false;
  const pickupAvailable = watch("pickup_available") ?? false;
  const deliveryAvailable = watch("delivery_available") ?? false;
  const dineInAvailable = watch("dine_in_available") ?? false;
  const liveAvailabilityEnabled = watch("live_availability_enabled") ?? false;

  const selectedMainCategory = mainCategories.find((c) => c.id === mainCategoryId);
  const isService = ["services", "experiences"].includes(selectedMainCategory?.slug);

  const addGroup = () =>
    setValue("option_groups", [
      ...optionGroups,
      { name_nl: "", name_en: "", selection_type: "single", is_required: false, options: [] },
    ]);

  const updateGroup = (i, patch) =>
    setValue(
      "option_groups",
      optionGroups.map((g, idx) => (idx === i ? { ...g, ...patch } : g)),
      { shouldValidate: true },
    );

  const removeGroup = (i) =>
    setValue("option_groups", optionGroups.filter((_, idx) => idx !== i), { shouldValidate: true });

  const addOption = (gi) =>
    updateGroup(gi, {
      options: [
        ...(optionGroups[gi].options ?? []),
        { name_nl: "", name_en: "", description_nl: "", description_en: "", price_delta: 0, is_default: false },
      ],
    });

  const updateOption = (gi, oi, patch) =>
    updateGroup(gi, {
      options: optionGroups[gi].options.map((o, idx) => (idx === oi ? { ...o, ...patch } : o)),
    });

  const removeOption = (gi, oi) =>
    updateGroup(gi, { options: optionGroups[gi].options.filter((_, idx) => idx !== oi) });

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_260px]">
      <form id={id} onSubmit={handleSubmit(onSubmit)} noValidate className="min-w-0 space-y-4">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="basic" className="cursor-pointer">Basic</TabsTrigger>
            <TabsTrigger value="options" className="cursor-pointer">
              Options & variants{optionGroups.length ? ` (${optionGroups.length})` : ""}
            </TabsTrigger>
            <TabsTrigger value="media" className="cursor-pointer">Media</TabsTrigger>
          </TabsList>

          {/* ── Basic ── */}
          <TabsContent value="basic" className="space-y-4 pt-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field
                label="Category"
                error={errors.main_category_id?.message}
                hint="Managed from the admin app's Categories page."
              >
                <Select
                  value={mainCategoryId}
                  onValueChange={(v) => setValue("main_category_id", v, { shouldValidate: true })}
                >
                  <SelectTrigger className="w-full cursor-pointer">
                    <SelectValue placeholder="Pick…" />
                  </SelectTrigger>
                  <SelectContent>
                    {mainCategories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Menu section" hint="This location's own tabs — manage from “Manage categories”.">
                <Select
                  value={categoryId || "none"}
                  onValueChange={(v) => setValue("category_id", v === "none" ? "" : v)}
                >
                  <SelectTrigger className="w-full cursor-pointer">
                    <SelectValue placeholder="No category" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No category</SelectItem>
                    {categories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>{c.name_en}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Name (EN)" error={errors.name_en?.message}>
                <Input placeholder="Avocado Toast" {...register("name_en")} className={errors.name_en ? "border-destructive" : ""} />
              </Field>
              <Field label="Name (NL)" error={errors.name_nl?.message}>
                <Input placeholder="Avocado toast" {...register("name_nl")} className={errors.name_nl ? "border-destructive" : ""} />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Price (€)" error={errors.price?.message}>
                <Input type="number" step="0.01" min="0" placeholder="10.50" {...register("price")} />
              </Field>
              <Field
                label={isService ? "Duration (min)" : "Preparation time (min)"}
                error={errors.duration_minutes?.message}
              >
                <Input type="number" step="1" min="0" placeholder="15" {...register("duration_minutes")} />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Description (EN)">
                <textarea
                  rows={3}
                  {...register("description_en")}
                  placeholder="Avocado, sourdough, herbs and optional extra egg."
                  className="w-full resize-y rounded-md border border-border px-3 py-2 text-sm text-charcoal outline-none focus:ring-2 focus:ring-ring/30 bg-surface"
                />
              </Field>
              <Field label="Description (NL)">
                <textarea
                  rows={3}
                  {...register("description_nl")}
                  placeholder="Avocado, zuurdesem, kruiden en optioneel extra ei."
                  className="w-full resize-y rounded-md border border-border px-3 py-2 text-sm text-charcoal outline-none focus:ring-2 focus:ring-ring/30 bg-surface"
                />
              </Field>
            </div>

            <Field label="Allergens and dietary tags" hint="Press Enter or Add to add a tag.">
              <TagInput tags={allergenTags} onChange={(tags) => setValue("allergen_tags", tags, { shouldValidate: true })} />
            </Field>
          </TabsContent>

          {/* ── Options & variants ── */}
          <TabsContent value="options" className="space-y-3 pt-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-muted-fg">
                One group per choice a customer makes — e.g. “Size” (single choice) or “Extras” (multiple choice).
              </p>
              <Button type="button" size="sm" variant="outline" className="cursor-pointer shrink-0" onClick={addGroup}>
                <Plus size={13} /> Add group
              </Button>
            </div>

            {optionGroups.length === 0 ? (
              <p className="rounded-md border border-dashed border-border p-4 text-center text-xs text-muted-fg">
                No option groups yet. This offer will be sold as-is.
              </p>
            ) : (
              <div className="space-y-3">
                {optionGroups.map((group, gi) => (
                  <div key={gi} className="space-y-3 rounded-lg border border-border bg-surface p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
                        <Input
                          placeholder="Group name (EN), e.g. Size"
                          value={group.name_en}
                          onChange={(e) => updateGroup(gi, { name_en: e.target.value })}
                        />
                        <Input
                          placeholder="Group name (NL), e.g. Formaat"
                          value={group.name_nl}
                          onChange={(e) => updateGroup(gi, { name_nl: e.target.value })}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => removeGroup(gi)}
                        className="cursor-pointer rounded p-1.5 text-muted-fg hover:text-destructive"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-4">
                      <SelectionTypeToggle
                        value={group.selection_type}
                        onChange={(v) => updateGroup(gi, { selection_type: v })}
                      />
                      <div className="flex items-center gap-2">
                        <Label className="text-xs font-normal">Required</Label>
                        <Switch
                          checked={group.is_required}
                          onCheckedChange={(v) => updateGroup(gi, { is_required: v })}
                          className="cursor-pointer"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      {(group.options ?? []).map((opt, oi) => (
                        <div key={oi} className="flex items-center gap-2 rounded-md border border-border bg-surface-muted p-2">
                          <Input
                            className="flex-1"
                            placeholder="Option (EN), e.g. Small"
                            value={opt.name_en}
                            onChange={(e) => updateOption(gi, oi, { name_en: e.target.value })}
                          />
                          <Input
                            className="flex-1"
                            placeholder="Option (NL), e.g. Klein"
                            value={opt.name_nl}
                            onChange={(e) => updateOption(gi, oi, { name_nl: e.target.value })}
                          />
                          <Input
                            type="number"
                            step="0.01"
                            className="w-24 shrink-0"
                            placeholder="+€"
                            value={opt.price_delta}
                            onChange={(e) => updateOption(gi, oi, { price_delta: e.target.value })}
                          />
                          <button
                            type="button"
                            onClick={() => removeOption(gi, oi)}
                            className="cursor-pointer shrink-0 rounded p-1.5 text-muted-fg hover:text-destructive"
                          >
                            <X size={13} />
                          </button>
                        </div>
                      ))}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="cursor-pointer"
                        onClick={() => addOption(gi)}
                      >
                        <Plus size={12} /> Add option
                      </Button>
                      {errors.option_groups?.[gi]?.options?.message && (
                        <p className="text-xs text-destructive">{errors.option_groups[gi].options.message}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>

          {/* ── Media ── */}
          <TabsContent value="media" className="space-y-3 pt-4">
            {!offerId ? (
              <p className="rounded-md border border-dashed border-border p-6 text-center text-xs text-muted-fg">
                Save the offer first, then come back here to add a photo.
              </p>
            ) : (
              <div className="space-y-3">
                <label
                  className={`group relative flex aspect-[21/9] w-full cursor-pointer items-center justify-center overflow-hidden rounded-lg border transition-colors ${
                    imageUrl
                      ? "border-border"
                      : "border border-dashed border-border hover:border-gold/50 hover:bg-gold/5"
                  }`}
                >
                  {imageUrl ? (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={imageUrl} alt="" className="h-full w-full object-cover" />
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition-all group-hover:bg-black/40 group-hover:opacity-100">
                        <span className="flex items-center gap-1.5 text-xs font-medium text-white">
                          {uploadImage.isPending ? <Loader2 size={13} className="animate-spin" /> : <ImagePlus size={13} />}
                          Replace image
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          handleDeleteImage();
                        }}
                        disabled={deleteImage.isPending}
                        className="absolute top-2 right-2 cursor-pointer rounded-full bg-black/60 p-1.5 text-white hover:bg-black/80"
                      >
                        {deleteImage.isPending ? <Loader2 size={13} className="animate-spin" /> : <X size={13} />}
                      </button>
                    </>
                  ) : (
                    <span className="flex flex-col items-center gap-1.5 text-xs text-muted-fg">
                      {uploadImage.isPending ? (
                        <Loader2 size={18} className="animate-spin" />
                      ) : (
                        <ImagePlus size={18} />
                      )}
                      {uploadImage.isPending ? "Uploading…" : "Click to upload image"}
                    </span>
                  )}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={handleImageChange}
                  />
                </label>

                {imageError && <p className="text-xs text-destructive">{imageError}</p>}
                <p className="text-xs text-muted-fg">JPEG, PNG, or WebP, max 5MB.</p>
              </div>
            )}
          </TabsContent>
        </Tabs>

        {error && (
          <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
      </form>

      {/* ── Order channels (persistent, mirrors mockup's right rail) ── */}
      <div className="space-y-3">
        <div className="space-y-3 rounded-lg border border-border bg-surface p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-charcoal">Order channels</p>

          <div className="flex items-center justify-between gap-2">
            <div>
              <Label className="text-sm font-normal">Orderable</Label>
              <p className="text-xs text-muted-fg">Enable this offer for LC Order</p>
            </div>
            <Switch
              checked={orderable}
              onCheckedChange={(v) => setValue("orderable", v, { shouldDirty: true })}
              className="cursor-pointer shrink-0"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <div>
              <Label className="text-sm font-normal">Pickup</Label>
              <p className="text-xs text-muted-fg">Available for collection</p>
            </div>
            <Switch
              checked={pickupAvailable}
              onCheckedChange={(v) => setValue("pickup_available", v, { shouldDirty: true })}
              className="cursor-pointer shrink-0"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <div>
              <Label className="text-sm font-normal">Delivery</Label>
              <p className="text-xs text-muted-fg">Available inside delivery zones</p>
            </div>
            <Switch
              checked={deliveryAvailable}
              onCheckedChange={(v) => setValue("delivery_available", v, { shouldDirty: true })}
              className="cursor-pointer shrink-0"
            />
          </div>

          {/* Dine-in only makes sense for Food & Drink offers — the primary
              signal used to gate the On Location order channel. */}
          {selectedMainCategory?.slug === "eat-drink" && (
            <div className="flex items-center justify-between gap-2">
              <div>
                <Label className="text-sm font-normal">Dine-in</Label>
                <p className="text-xs text-muted-fg">Available on-site</p>
              </div>
              <Switch
                checked={dineInAvailable}
                onCheckedChange={(v) => setValue("dine_in_available", v, { shouldDirty: true })}
                className="cursor-pointer shrink-0"
              />
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <div>
              <Label className="text-sm font-normal">Live availability</Label>
              <p className="text-xs text-muted-fg">Fast toggle saves immediately</p>
            </div>
            <Switch
              checked={liveAvailabilityEnabled}
              onCheckedChange={(v) => setValue("live_availability_enabled", v, { shouldDirty: true })}
              className="cursor-pointer shrink-0"
            />
          </div>
        </div>

        <div className="rounded-lg border border-gold/30 bg-gold/5 p-3">
          <p className="text-xs text-muted-fg">
            <span className="font-semibold text-charcoal">Order integrity: </span>
            Required options must be valid before Add. Price changes are rechecked before payment.
          </p>
        </div>
      </div>
    </div>
  );
}
