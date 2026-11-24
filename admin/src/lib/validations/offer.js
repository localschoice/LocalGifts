import { z } from "zod";

const emptyToUndef = (v) => (v === "" || v === null ? undefined : v);
const optionalNumber = z.preprocess(emptyToUndef, z.coerce.number().min(0).optional());

export const offerOptionSchema = z.object({
  name_nl:        z.string().min(1, "Dutch name is required"),
  name_en:        z.string().min(1, "English name is required"),
  description_nl: z.string().optional(),
  description_en: z.string().optional(),
  price_delta:    z.preprocess(emptyToUndef, z.coerce.number().default(0)),
  is_default:     z.boolean().optional().default(false),
});

export const offerOptionGroupSchema = z.object({
  name_nl:        z.string().min(1, "Dutch name is required"),
  name_en:        z.string().min(1, "English name is required"),
  selection_type: z.enum(["single", "multiple"]),
  is_required:    z.boolean().optional().default(false),
  options:        z.array(offerOptionSchema).min(1, "Add at least one option"),
});

export const offerSchema = z.object({
  main_category_id:   z.string().min(1, "Category is required"),
  category_id:        z.string().optional(),
  name_nl:             z.string().min(1, "Dutch name is required"),
  name_en:             z.string().min(1, "English name is required"),
  description_nl:      z.string().optional(),
  description_en:      z.string().optional(),
  price:               z.preprocess(emptyToUndef, z.coerce.number().min(0, "Price must be 0 or more")),
  duration_minutes:    optionalNumber,
  allergen_tags:       z.array(z.string()).optional().default([]),
  orderable:                  z.boolean().optional().default(false),
  pickup_available:           z.boolean().optional().default(false),
  delivery_available:         z.boolean().optional().default(false),
  dine_in_available:          z.boolean().optional().default(false),
  live_availability_enabled:  z.boolean().optional().default(false),
  featured:                   z.boolean().optional().default(false),
  option_groups:       z.array(offerOptionGroupSchema).optional().default([]),
});

export const offerCategorySchema = z.object({
  name_nl: z.string().min(1, "Dutch name is required"),
  name_en: z.string().min(1, "English name is required"),
});
