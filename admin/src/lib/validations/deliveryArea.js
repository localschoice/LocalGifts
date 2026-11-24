import { z } from "zod";

const emptyToUndef = (v) => (v === "" || v === null ? undefined : v);

// Splits a textarea of postcodes (one per line, or comma/space-separated)
// into a clean, deduped, upper-cased list.
export function parsePostcodesInput(raw) {
  return [...new Set(
    (raw ?? "")
      .split(/[\n,]+/)
      .map((s) => s.trim().replace(/\s+/g, "").toUpperCase())
      .filter(Boolean)
  )];
}

export const deliveryAreaSchema = z
  .object({
    name: z.string().min(1, "Area name is required"),
    center_source: z.enum(["area", "city"], { required_error: "Pick an Area or City to center this on" }),
    center_area_id: z.string().optional(),
    center_city_id: z.string().optional(),
    match_type: z.enum(["radius", "postcode"]),
    radius_min_km: z.preprocess(emptyToUndef, z.coerce.number().min(0, "Must be 0 or more").optional()),
    radius_max_km: z.preprocess(emptyToUndef, z.coerce.number().min(0).optional()),
    postcodes: z.array(z.string()).optional(),
    is_active: z.boolean().default(true),
    default_delivery_fee: z.preprocess(emptyToUndef, z.coerce.number().min(0, "Must be 0 or more").default(0)),
    default_minimum_order_amount: z.preprocess(emptyToUndef, z.coerce.number().min(0, "Must be 0 or more").default(0)),
    default_eta_min_minutes: z.preprocess(emptyToUndef, z.coerce.number().min(0, "Must be 0 or more").optional()),
    default_eta_max_minutes: z.preprocess(emptyToUndef, z.coerce.number().min(0, "Must be 0 or more").optional()),
  })
  .refine((data) => (data.center_source === "area" ? !!data.center_area_id : true), {
    message: "Select an area",
    path: ["center_area_id"],
  })
  .refine((data) => (data.center_source === "city" ? !!data.center_city_id : true), {
    message: "Select a city",
    path: ["center_city_id"],
  })
  .refine((data) => (data.match_type === "radius" ? data.radius_min_km !== undefined : true), {
    message: "Required for a radius-based area",
    path: ["radius_min_km"],
  })
  .refine(
    (data) => data.match_type !== "radius" || data.radius_max_km === undefined || data.radius_max_km > data.radius_min_km,
    { message: "Must be greater than the minimum radius", path: ["radius_max_km"] },
  )
  .refine((data) => (data.match_type === "postcode" ? (data.postcodes?.length ?? 0) > 0 : true), {
    message: "Add at least one postcode",
    path: ["postcodes"],
  })
  .refine(
    (data) =>
      data.default_eta_min_minutes === undefined ||
      data.default_eta_max_minutes === undefined ||
      data.default_eta_max_minutes >= data.default_eta_min_minutes,
    { message: "Must be greater than or equal to the minimum", path: ["default_eta_max_minutes"] },
  );
