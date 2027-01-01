import { z } from "zod";

/** Same limits as the server (lg.selected.followup.service.js FOLLOWUP_LIMITS); the server checks again. */
export const followUpSchema = (limits = { subject: 120, body: 800 }) => z.object({
  to: z.string().trim().email("Fill in one valid email address."),
  subject: z.string().trim().min(1, "Fill in a subject.").max(limits.subject, `The subject is too long (max. ${limits.subject} characters).`),
  body: z.string().trim().min(1, "Fill in the text.").max(limits.body, `The text is too long (max. ${limits.body} characters).`),
});

export function fieldErrors(schema, values) {
  const r = schema.safeParse(values);
  if (r.success) return {};
  const out = {};
  for (const issue of r.error.issues) out[issue.path[0]] ??= issue.message;
  return out;
}
