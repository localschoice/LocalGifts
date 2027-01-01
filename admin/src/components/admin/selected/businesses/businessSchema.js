import { z } from "zod";

/** Same rules as the server (services/lg.selected.businesses.service.js); the server checks again, including the envelope letters. */
export const businessSchema = z.object({
  name: z.string().trim().min(1, "Fill in the name.").max(60, "The name is too long (max. 60 characters)."),
  area: z.string().trim().min(1, "Fill in the area.").max(40, "The area is too long (max. 40 characters)."),
  category: z.string().min(1, "Choose a category."),
  single: z.boolean(),
  candidate_id: z.coerce.number().int("Choose a number from 1 to 999.").min(1, "Choose a number from 1 to 999.").max(999, "Choose a number from 1 to 999."),
});

export const BUSINESS_ERRORS = {
  business_changed: "Someone else changed this business in the meantime. The latest list is shown now; try again.",
  number_taken: null,
  not_ready: "Managing businesses is not available yet: the database update has not been applied.",
  manager_required: "Only a manager can change the businesses.",
  unknown_business: "This business is no longer in the list.",
};

export function businessError(err) {
  const d = err?.data ?? {};
  if (d.message) return d.message;
  return BUSINESS_ERRORS[d.error] ?? "Something went wrong. Try again.";
}
