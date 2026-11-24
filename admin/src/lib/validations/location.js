import { z } from "zod";

// The API returns `null` (not `undefined`) for unset optional text columns
// (partner_id, why_selected_*, address, …), but a plain `z.string().optional()`
// only accepts `string | undefined` — `null` fails validation. Since
// LocationForm seeds react-hook-form directly from the API response, that
// blocked saving any location with unset optional fields, even on tabs the
// admin never touched. Coerce null -> undefined before validating so these
// fields are genuinely optional regardless of how the value is "empty".
const nullableOptional = (schema) => z.preprocess((v) => (v === null ? undefined : v), schema);
const optionalString = () => nullableOptional(z.string().optional());
const optionalUrl = (message) => nullableOptional(z.string().url(message).or(z.literal("")).optional());
const optionalEmail = (message) => nullableOptional(z.string().email(message).or(z.literal("")).optional());

export const locationSchema = z.object({
  name:                z.string().min(1, "Name is required"),
  main_category_id:    z.string().min(1, "Main category is required"),
  primary_label_id:    z.string().min(1, "Primary category label is required"),
  secondary_label_ids: z.array(z.string()).optional().default([]),
  description_nl:      z.string().min(1, "Dutch description is required"),
  description_en:      z.string().min(1, "English description is required"),
  address:             optionalString(),
  // Only used to gate eligibility for postcode-type central delivery areas
  // (Admin → Delivery Areas) — not required, not shown on the customer side.
  postcode:            optionalString(),
  city_id:             z.string().min(1, "City is required"),
  website:             optionalUrl("Enter a valid URL"),
  slug:                optionalString(),
  partner_id:          optionalString(),
  coordinates:         z.object({ lat: z.number(), lng: z.number() }).nullable().optional(),
  contact_phone:       optionalString(),
  contact_email:       optionalEmail("Enter a valid email"),
  rating:              z.number().int().min(0).max(5).optional().default(0),
  rating_count:        z.number().int().min(0).optional().default(0),
  why_selected_intro_nl:    optionalString(),
  why_selected_intro_en:    optionalString(),
  why_selected_reason_1_nl: optionalString(),
  why_selected_reason_1_en: optionalString(),
  why_selected_reason_2_nl: optionalString(),
  why_selected_reason_2_en: optionalString(),
  why_selected_reason_3_nl: optionalString(),
  why_selected_reason_3_en: optionalString(),
  order_link:   optionalUrl("Enter a valid URL"),
  order_active: z.boolean().optional().default(true),
  book_link:    optionalUrl("Enter a valid URL"),
  book_active:  z.boolean().optional().default(true),
  pickup_available:   z.boolean().optional().default(false),
  delivery_available: z.boolean().optional().default(false),
  dine_in_available:  z.boolean().optional().default(false),
})
  .refine((d) => !d.order_active || !!(d.order_link && d.order_link.trim() !== ""),
    { message: "Order link is required while Order active is on", path: ["order_link"] })
  .refine((d) => !d.book_active || !!(d.book_link && d.book_link.trim() !== ""),
    { message: "Book link is required while Book active is on", path: ["book_link"] });

export const WEEKDAYS = [
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
];

export const VISIBILITY_OPTIONS = [
  { value: "public",         label: "Public",        hint: "Visible to everyone" },
  { value: "login_required", label: "Login required", hint: "Login required to reveal" },
  { value: "pass_required",  label: "Pass required",  hint: "Active pass required to reveal" },
];

export const ACTION_TYPE_OPTIONS = [
  { value: "scan",  label: "Scan",  hint: "Physical redemption via QR claim flow" },
  { value: "order", label: "Order", hint: "Sends the customer to the location's order link" },
  { value: "book",  label: "Book",  hint: "Sends the customer to the location's booking link" },
];

export const USAGE_LIMIT_OPTIONS = [
  { value: "once",      label: "One time",     hint: "Each pass can claim this deal once, ever" },
  { value: "per_day",   label: "Once per day", hint: "Each pass can claim this deal again on a new day" },
  { value: "unlimited", label: "Unlimited",    hint: "No claim limit per pass" },
];

export const FUNDING_OPTIONS = [
  { value: "location_funded", label: "Location-funded", hint: "This location covers the cost" },
  { value: "lc_funded",       label: "LC-funded",        hint: "Locals Choice covers the cost" },
];

const emptyToUndef = (v) => (v === "" || v === null ? undefined : v);
const optionalNumber = z.preprocess(emptyToUndef, z.coerce.number().min(0).optional());
const benefitType = z.preprocess(emptyToUndef, z.enum(["fixed", "percent"]).optional());

const checkpointSchema = z.object({
  amount:        z.preprocess(emptyToUndef, z.coerce.number().min(0, "Amount required")),
  benefit_type:  benefitType,
  benefit_value: optionalNumber,
  label:         z.string().optional(),
});

export const dealSchema = z
  .object({
    // Optional at the schema level so the same form works for both admin
    // (position picked explicitly, server still requires it on create) and
    // Business OS's Benefits page (server auto-assigns the free 1-3 slot —
    // see DealForm's `showPosition` prop).
    position:        z.coerce.number().int().min(1).max(3).optional(),
    deal_type:       z.preprocess(emptyToUndef, z.enum(["Direct Benefit", "Loyalty Reward", "Spend & Unlock"]).optional()),
    funding_source:  z.enum(["location_funded", "lc_funded"]).default("location_funded"),
    usage_limit_count: optionalNumber,
    title_en:        z.string().min(1, "English title is required"),
    title_nl:        z.string().min(1, "Dutch title is required"),
    trigger_moment:  z.string().optional(),
    valid_when:      z.string().optional(),
    valid_days:      z.array(z.enum(WEEKDAYS)).optional(),
    valid_time_start: z.string().optional(),
    valid_time_end:   z.string().optional(),
    spend_threshold: optionalNumber,
    benefit:         z.string().optional(),
    benefit_type:    benefitType,
    benefit_value:   optionalNumber,
    checkpoints:     z.array(checkpointSchema).optional(),
    description_en:  z.string().optional(),
    description_nl:  z.string().optional(),
    terms:           z.string().optional(),
    start_date:      z.string().optional(),
    end_date:        z.string().optional(),
    visibility:      z.enum(["public", "login_required", "pass_required"]).default("public"),
    action_type:     z.enum(["scan", "order", "book"]).default("scan"),
    usage_limit_type: z.enum(["once", "per_day", "unlimited"]).default("once"),
    pickup_available:   z.boolean().optional().default(false),
    delivery_available: z.boolean().optional().default(false),
    dine_in_available:  z.boolean().optional().default(false),
  })
  .refine(
    (d) =>
      (d.benefit && d.benefit.trim() !== "") ||
      d.benefit_value != null ||
      (Array.isArray(d.checkpoints) && d.checkpoints.length > 0),
    { message: "Set a benefit value, a benefit label, or at least one unlock tier", path: ["benefit"] }
  )
  .refine(
    (d) => d.deal_type !== "Direct Benefit" || d.action_type === "scan",
    { message: "Direct Benefit deals can only use the Scan action", path: ["action_type"] }
  )
  .refine(
    (d) => !d.valid_time_end || !!d.valid_time_start,
    { message: "Set a From time before setting a To time", path: ["valid_time_end"] }
  )
  .refine(
    (d) => !d.valid_time_start || !d.valid_time_end || d.valid_time_end > d.valid_time_start,
    { message: "Must be later than From", path: ["valid_time_end"] }
  );
