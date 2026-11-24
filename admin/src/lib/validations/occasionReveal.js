import { z } from "zod";

/**
 * Gift Reveal V10 — page-1 copy per occasion. Mirrors BACKEND services/adminOccasionReveal.service.js:validateRevealInput
 * (the server re-validates; this only gives inline errors before saving).
 */
export const REVEAL_TEXT_FIELDS = [
  { key: "overline", label: "Overline", hint: "Small red caps line" },
  { key: "headline_black", label: "Headline (black)", hint: "First headline line" },
  { key: "headline_accent", label: "Headline (red)", hint: "Second headline line" },
  { key: "preview_label", label: "Card label", hint: "Small caps label on the card" },
  { key: "preview_text", label: "Card text", hint: "One short line on the card" },
];

const text = z.string().trim().min(1, "Required").max(80, "Max 80 characters");
const side = z.object({
  overline: text,
  headline_black: text,
  headline_accent: text,
  preview_label: text,
  preview_text: text,
  icon_alt: z.string().trim().max(120, "Max 120 characters").optional(),
});
const optionalColor = z.union([z.literal(""), z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/, "Use #RRGGBB")]);

export const occasionRevealSchema = z.object({
  category_key: z.string().min(1, "Choose a category"),
  icon_asset: z.union([z.literal(""), z.string().trim().regex(/^[A-Za-z0-9_.-]+\.svg$/, "A file name ending in .svg")]),
  icon_accent: optionalColor,
  icon_background: optionalColor,
  shortcut_rank: z.union([z.literal(""), z.coerce.number().int("Whole number").min(1, "1 to 12").max(12, "1 to 12")]),
  copy: z.object({ nl: side, en: side }),
});

/** Flattens a zod error into { "copy.nl.overline": "Required", ... }. */
export function flattenRevealErrors(error) {
  const out = {};
  for (const issue of error.issues) out[issue.path.join(".")] = issue.message;
  return out;
}
