import { z } from "zod";

// Mirrors BACKEND/constants/localgifts.js — keep in sync by hand.
export const GIFT_TYPES = ["value", "offer"];
export const GIFT_CATEGORIES = ["groceries", "eat_drink", "experiences", "services"];

// Client decision 11 Nov: customer-facing names everywhere, Admin included; "value" / "offer" stay the internal types.
export const GIFT_TYPE_LABELS = { value: "Choice", offer: "Surprise" };
export const GIFT_CATEGORY_LABELS = {
  groceries: "Groceries",
  eat_drink: "Eat & Drink",
  experiences: "Experiences",
  services: "Services",
};

const emptyToUndef = (v) => (v === "" || v === null ? undefined : v);
const optionalPositiveNumber = z.preprocess(emptyToUndef, z.coerce.number().positive().optional());
const optionalString = z.preprocess(emptyToUndef, z.string().optional());
const optionalDate = z.preprocess(emptyToUndef, z.string().optional());

export const lgGiftSchema = z
  .object({
    type: z.enum(GIFT_TYPES, { errorMap: () => ({ message: "Choose a gift type" }) }),
    category: z.enum(GIFT_CATEGORIES, { errorMap: () => ({ message: "Choose a category" }) }),
    title_nl: z.string().min(1, "Dutch title is required"),
    title_en: z.string().min(1, "English title is required"),
    description_nl: optionalString,
    description_en: optionalString,
    price_cents: z.coerce.number().positive("Price must be greater than 0"),
    value_cents: optionalPositiveNumber,
    offer_conditions_nl: optionalString,
    offer_conditions_en: optionalString,
    validity_days: optionalPositiveNumber,
    end_date: optionalDate,
    quantity_limit: optionalPositiveNumber,
    image_url: optionalString,
  })
  .refine((d) => d.type !== "value" || d.value_cents != null, {
    message: "Value amount is required for Value gifts",
    path: ["value_cents"],
  });

// Prices/amounts are entered in euros in the form and converted to cents
// only on submit — see toFormDefaults/toSubmitPayload below.
export function toFormDefaults(gift) {
  return {
    type: gift?.type ?? "value",
    category: gift?.category ?? "",
    title_nl: gift?.title_nl ?? "",
    title_en: gift?.title_en ?? "",
    description_nl: gift?.description_nl ?? "",
    description_en: gift?.description_en ?? "",
    price_cents: gift?.price_cents != null ? gift.price_cents / 100 : "",
    value_cents: gift?.value_cents != null ? gift.value_cents / 100 : "",
    offer_conditions_nl: gift?.offer_conditions_nl ?? "",
    offer_conditions_en: gift?.offer_conditions_en ?? "",
    validity_days: gift?.validity_days ?? "",
    end_date: gift?.end_date ? gift.end_date.slice(0, 10) : "",
    quantity_limit: gift?.quantity_limit ?? "",
    image_url: gift?.image_url ?? "",
  };
}

export function toSubmitPayload(values) {
  return {
    ...values,
    price_cents: Math.round(Number(values.price_cents) * 100),
    value_cents: values.type === "value" && values.value_cents != null ? Math.round(Number(values.value_cents) * 100) : null,
    end_date: values.end_date ? new Date(values.end_date).toISOString() : null,
  };
}
