import { z } from "zod";
import { PERMISSION_TEMPLATE_KEYS } from "@/lib/teamPermissions";

const roleAndPermissionsSchema = z.object({
  base_role: z.enum(["manager", "staff"], { required_error: "Pick a role" }),
  permission_templates: z.array(z.enum(PERMISSION_TEMPLATE_KEYS)).optional().default([]),
});

function requireTemplatesForStaff(data, ctx) {
  if (data.base_role === "staff" && data.permission_templates.length === 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["permission_templates"],
      message: "Pick at least one permission template",
    });
  }
}

export const inviteMemberSchema = roleAndPermissionsSchema
  .extend({
    name: z.string().min(1, "Name is required"),
    email: z.string().min(1, "Email is required").email("Enter a valid email"),
  })
  .superRefine(requireTemplatesForStaff);

// Editing an existing member — name/email are read-only after invite.
export const updateMemberSchema = roleAndPermissionsSchema.superRefine(requireTemplatesForStaff);
