import { z } from "zod";

// Position (sort_order) is intentionally not part of these schemas: the
// backend appends new entries at the last position, and order changes only
// through the drag-to-reorder endpoints.
export const mainCategorySchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  // Optional — the backend defaults name_nl to name when left blank
  // (migration 150), so this isn't required to save a category.
  name_nl: z.string().trim().optional(),
  image_url: z.string().optional().nullable(),
  // One-line text shown under the category on the customer Home (EN + NL).
  description_en: z.string().trim().max(120, "Keep it under 120 characters").optional().nullable(),
  description_nl: z.string().trim().max(120, "Keep it under 120 characters").optional().nullable(),
});

export const categoryLabelSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  name_nl: z.string().trim().optional(),
  main_category_id: z.string().min(1, "Main category is required"),
  image_url: z.string().optional().nullable(),
});
