"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { deliveryAreaSchema, parsePostcodesInput } from "@/lib/validations/deliveryArea";
import { useAreas } from "@/hooks/useAreas";
import { useCities } from "@/hooks/useCities";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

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

// A delivery area's center is either an Admin-managed Area or City (see
// /admin/areas) — its coordinates are what radius bands are measured from.
export default function DeliveryAreaForm({ id, defaultValues, onSubmit, error }) {
  const { data: allAreas = [] } = useAreas();
  const { data: allCities = [] } = useCities();

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(deliveryAreaSchema),
    defaultValues: {
      name: defaultValues?.name ?? "",
      center_source: defaultValues?.center_source ?? "city",
      center_area_id: defaultValues?.center_area_id ?? "",
      center_city_id: defaultValues?.center_city_id ?? "",
      match_type: defaultValues?.match_type ?? "radius",
      radius_min_km: defaultValues?.radius_min_km ?? 0,
      radius_max_km: defaultValues?.radius_max_km ?? "",
      postcodes: defaultValues?.postcodes ?? [],
      is_active: defaultValues?.is_active ?? true,
      default_delivery_fee: defaultValues?.default_delivery_fee ?? 0,
      default_minimum_order_amount: defaultValues?.default_minimum_order_amount ?? 0,
      default_eta_min_minutes: defaultValues?.default_eta_min_minutes ?? "",
      default_eta_max_minutes: defaultValues?.default_eta_max_minutes ?? "",
    },
  });

  const centerSource = watch("center_source");
  const matchType = watch("match_type");
  const [postcodesText, setPostcodesText] = useState((defaultValues?.postcodes ?? []).join("\n"));

  useEffect(() => {
    setValue("postcodes", parsePostcodesInput(postcodesText), { shouldValidate: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postcodesText]);

  const submit = (values) => {
    const payload = {
      name: values.name,
      center_source: values.center_source,
      match_type: values.match_type,
      is_active: values.is_active,
      default_delivery_fee: values.default_delivery_fee,
      default_minimum_order_amount: values.default_minimum_order_amount,
      default_eta_min_minutes: values.default_eta_min_minutes ?? null,
      default_eta_max_minutes: values.default_eta_max_minutes ?? null,
    };
    if (values.center_source === "area") payload.center_area_id = values.center_area_id;
    else payload.center_city_id = values.center_city_id;
    if (values.match_type === "radius") {
      payload.radius_min_km = values.radius_min_km;
      payload.radius_max_km = values.radius_max_km ?? null;
    } else {
      payload.postcodes = values.postcodes;
    }
    onSubmit(payload);
  };

  return (
    <form id={id} onSubmit={handleSubmit(submit)} className="space-y-4">
      {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

      <Field label="Area name" error={errors.name?.message}>
        <Input {...register("name")} placeholder="e.g. Amsterdam Centre" autoFocus />
      </Field>

      <Field label="Center on" hint="Radius bands are measured from this Area or City's coordinates">
        <div className="flex gap-2">
          {["city", "area"].map((source) => (
            <button
              key={source}
              type="button"
              onClick={() => setValue("center_source", source, { shouldValidate: true, shouldDirty: true })}
              className={`cursor-pointer rounded-md border px-3 py-1.5 text-sm capitalize transition-colors ${
                centerSource === source
                  ? "border-gold bg-gold/10 text-charcoal font-medium"
                  : "border-border bg-surface text-muted-fg hover:border-gold/50 hover:text-charcoal"
              }`}
            >
              {source}
            </button>
          ))}
        </div>
      </Field>

      {centerSource === "area" ? (
        <Field label="Area" error={errors.center_area_id?.message}>
          <Select
            value={watch("center_area_id") ?? ""}
            onValueChange={(v) => setValue("center_area_id", v, { shouldValidate: true, shouldDirty: true })}
          >
            <SelectTrigger className="cursor-pointer">
              <SelectValue placeholder="Select an area…" />
            </SelectTrigger>
            <SelectContent>
              {allAreas.filter((a) => a.coordinates?.lat != null).map((a) => (
                <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {allAreas.some((a) => a.coordinates?.lat == null) && (
            <p className="text-xs text-muted-fg">Areas without coordinates set aren&apos;t listed — add coordinates under Admin → Areas.</p>
          )}
        </Field>
      ) : (
        <Field label="City" error={errors.center_city_id?.message}>
          <Select
            value={watch("center_city_id") ?? ""}
            onValueChange={(v) => setValue("center_city_id", v, { shouldValidate: true, shouldDirty: true })}
          >
            <SelectTrigger className="cursor-pointer">
              <SelectValue placeholder="Select a city…" />
            </SelectTrigger>
            <SelectContent>
              {allCities.filter((c) => c.coordinates?.lat != null).map((c) => (
                <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {allCities.some((c) => c.coordinates?.lat == null) && (
            <p className="text-xs text-muted-fg">Cities without coordinates set aren&apos;t listed — add coordinates under Admin → Areas.</p>
          )}
        </Field>
      )}

      <Field label="Area type" hint="When zones overlap, coverage is decided by each location's assignment priority (set from the delivery area's detail page).">
        <div className="flex gap-2">
          {["radius", "postcode"].map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setValue("match_type", type, { shouldValidate: true, shouldDirty: true })}
              className={`cursor-pointer rounded-md border px-3 py-1.5 text-sm transition-colors ${
                matchType === type
                  ? "border-gold bg-gold/10 text-charcoal font-medium"
                  : "border-border bg-surface text-muted-fg hover:border-gold/50 hover:text-charcoal"
              }`}
            >
              {type === "radius" ? "Radius (km)" : "Postal codes"}
            </button>
          ))}
        </div>
      </Field>

      {matchType === "radius" ? (
        <div className="space-y-1.5">
          <Label>Distance (from this zone&apos;s center)</Label>
          <div className="grid grid-cols-2 gap-3">
            <Field label="From (km)" error={errors.radius_min_km?.message}>
              <Input type="number" step="0.1" min="0" {...register("radius_min_km")} />
            </Field>
            <Field label="Up to (km)" error={errors.radius_max_km?.message} hint="Leave blank for no outer limit">
              <Input type="number" step="0.1" min="0" placeholder="No limit" {...register("radius_max_km")} />
            </Field>
          </div>
        </div>
      ) : (
        <Field label="Postal codes" error={errors.postcodes?.message} hint="One per line (or comma-separated)">
          <textarea
            value={postcodesText}
            onChange={(e) => setPostcodesText(e.target.value)}
            rows={5}
            placeholder={"1012 AB\n1012 AC\n1013 XX"}
            className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm font-mono text-charcoal placeholder:text-muted-fg focus:outline-none focus:ring-2 focus:ring-gold/40"
          />
        </Field>
      )}

      <div className="space-y-1.5">
        <Label>Defaults for locations assigned to this zone</Label>
        <p className="text-xs text-muted-fg">
          Applied when a location is first assigned — fee, minimum order, and delivery time stay editable per location afterward.
        </p>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Delivery fee (€)" error={errors.default_delivery_fee?.message}>
            <Input type="number" step="0.01" min="0" {...register("default_delivery_fee")} />
          </Field>
          <Field label="Minimum order (€)" error={errors.default_minimum_order_amount?.message}>
            <Input type="number" step="0.01" min="0" {...register("default_minimum_order_amount")} />
          </Field>
          <Field label="Estimated delivery time (min)" error={errors.default_eta_min_minutes?.message ?? errors.default_eta_max_minutes?.message}>
            <div className="flex items-center gap-1.5">
              <Input type="number" min="0" placeholder="30" {...register("default_eta_min_minutes")} />
              <span className="text-muted-fg">–</span>
              <Input type="number" min="0" placeholder="45" {...register("default_eta_max_minutes")} />
            </div>
          </Field>
        </div>
      </div>

      <div className="flex items-center justify-between rounded-md border border-border px-3 py-2.5">
        <div>
          <Label>Active</Label>
          <p className="text-xs text-muted-fg">Orders accepted in this zone</p>
        </div>
        <Switch
          checked={watch("is_active")}
          onCheckedChange={(v) => setValue("is_active", v, { shouldDirty: true })}
          className="cursor-pointer"
        />
      </div>
    </form>
  );
}
