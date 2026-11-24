"use client";

import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { inviteMemberSchema, updateMemberSchema } from "@/lib/validations/team";
import { PERMISSION_TEMPLATES, PERMISSION_TEMPLATE_KEYS, BASE_ROLE_OPTIONS } from "@/lib/teamPermissions";
import FormDialog from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

function Field({ label, error, children }) {
  return (
    <div className="space-y-1.5">
      {label && <Label>{label}</Label>}
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

const FORM_ID = "team-member-form";

// Shared invite/edit form — editing an existing member locks name/email
// (set once at invite time) and only lets the base role & permission
// templates change.
export default function InviteMemberDialog({ open, onOpenChange, member, onSubmit, isSubmitting, error }) {
  const isEdit = !!member;
  const schema = isEdit ? updateMemberSchema : inviteMemberSchema;

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      name: "",
      email: "",
      base_role: "staff",
      permission_templates: [],
    },
  });

  useEffect(() => {
    if (!open) return;
    reset({
      name: member?.name ?? "",
      email: member?.email ?? "",
      base_role: member?.base_role ?? "staff",
      permission_templates: member?.permission_templates ?? [],
    });
  }, [open, member, reset]);

  const baseRole = watch("base_role");
  const permissionTemplates = watch("permission_templates") ?? [];

  const toggleTemplate = (key, checked) => {
    setValue(
      "permission_templates",
      checked ? [...permissionTemplates, key] : permissionTemplates.filter((t) => t !== key),
      { shouldValidate: true },
    );
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={isEdit ? `Change role — ${member.name}` : "Invite member"}
      formId={FORM_ID}
      isSubmitting={isSubmitting}
      submitLabel={isEdit ? "Save" : "Send invite"}
    >
      <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Name" error={errors.name?.message}>
            <Input placeholder="Anna Vermeer" disabled={isEdit} {...register("name")} />
          </Field>
          <Field label="Email" error={errors.email?.message}>
            <Input type="email" placeholder="anna@example.com" disabled={isEdit} {...register("email")} />
          </Field>
        </div>

        <Field label="Base role" error={errors.base_role?.message}>
          <Select
            value={baseRole}
            onValueChange={(v) => setValue("base_role", v, { shouldValidate: true })}
          >
            <SelectTrigger className="w-full cursor-pointer">
              <SelectValue placeholder="Pick a role…" />
            </SelectTrigger>
            <SelectContent>
              {BASE_ROLE_OPTIONS.map((r) => (
                <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        {baseRole === "manager" && (
          <p className="rounded-lg border border-border bg-surface-muted p-3 text-xs text-muted-fg">
            Manager gets a fixed permission set: Profile, Menu, Benefits, Claims, Orders, Team.
          </p>
        )}

        {baseRole === "staff" && (
          <Field label="Permission templates" error={errors.permission_templates?.message}>
            <div className="space-y-2 rounded-lg border border-border p-3">
              {PERMISSION_TEMPLATE_KEYS.map((key) => (
                <label key={key} className="flex cursor-pointer items-start gap-2.5">
                  <Checkbox
                    className="mt-0.5"
                    checked={permissionTemplates.includes(key)}
                    onCheckedChange={(checked) => toggleTemplate(key, checked === true)}
                  />
                  <span>
                    <span className="block text-sm font-medium text-charcoal">{PERMISSION_TEMPLATES[key].label}</span>
                    <span className="block text-xs text-muted-fg">{PERMISSION_TEMPLATES[key].description}</span>
                  </span>
                </label>
              ))}
            </div>
          </Field>
        )}

        {error && (
          <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
      </form>
    </FormDialog>
  );
}
