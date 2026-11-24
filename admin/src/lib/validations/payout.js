import { z } from "zod";

// Basic IBAN shape check (2 letters, 2 check digits, up to 30 alphanumerics)
// — not a full mod-97 checksum validation, just enough to catch obvious typos.
const IBAN_RE = /^[A-Z]{2}\d{2}[A-Z0-9]{1,30}$/i;

export const payoutDetailsSchema = z.object({
  account_holder_name: z.string().trim().min(2, "Required"),
  iban: z.string().trim().regex(IBAN_RE, "Enter a valid IBAN"),
  bank_name: z.string().trim().min(2, "Required"),
  agree_to_terms: z.literal(true, {
    errorMap: () => ({ message: "You must agree to the payout terms" }),
  }),
});
