import { z } from "zod";
import { WEEKDAYS } from "@/lib/validations/location";

export { WEEKDAYS };

// Business OS's "Profile" page — partner self-edit of the same `locations`
// row admin's LocationForm manages, trimmed to the 8 sections in the mock
// (see the Profile plan for the full list of admin-only fields excluded
// here: slug, partner_id, rating(_count), category labels, order/book
// links, dine_in/pickup/delivery_available).
export const profileSchema = z.object({
  name: z.string().min(1, "Name is required"),
  main_category_id: z.string().min(1, "Primary category is required"),
  description_nl: z.string().min(1, "Dutch description is required"),
  description_en: z.string().min(1, "English description is required"),
  why_selected_intro_nl: z.string().optional(),
  why_selected_intro_en: z.string().optional(),
  address: z.string().optional(),
  city_id: z.string().optional(),
  coordinates: z.object({ lat: z.number(), lng: z.number() }).nullable().optional(),
  website: z.string().url("Enter a valid URL").or(z.literal("")).optional(),
  contact_phone: z.string().optional(),
  contact_email: z.string().email("Enter a valid email").or(z.literal("")).optional(),
  social_instagram: z.string().url("Enter a valid URL").or(z.literal("")).optional(),
  social_facebook: z.string().url("Enter a valid URL").or(z.literal("")).optional(),
  social_tiktok: z.string().url("Enter a valid URL").or(z.literal("")).optional(),
  active: z.boolean().default(true),
});

export const specialDateSchema = z.object({
  date: z.string().min(1, "Date is required"),
  closed: z.boolean().default(true),
  open_time: z.string().optional(),
  close_time: z.string().optional(),
  note: z.string().optional(),
});

export const PROFILE_SECTIONS = [
  { key: "basic", label: "Basic info" },
  { key: "contact", label: "Contact" },
  { key: "address", label: "Address" },
  { key: "hours", label: "Opening hours" },
  { key: "specialDates", label: "Special dates" },
  { key: "gallery", label: "Gallery" },
  { key: "social", label: "Social links" },
  { key: "visibility", label: "Visibility" },
];
