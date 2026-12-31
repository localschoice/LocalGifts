"use client";

/**
 * Client brief 31 Dec 2026: the LocalGifts contact details, one set of fields for the Coming Soon page (Dutch and English) and every
 * Selected invitation email sent from now on. Showing them is mandatory, so every field is required.
 */
import { useState } from "react";
import { z } from "zod";
import { Contact } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSaveSiteContact, useSiteContact } from "@/hooks/useSiteContent";

const FIELDS = [
  { key: "email", label: "Email address", type: "email", hint: "Linked as an email link." },
  { key: "phone", label: "Phone number", type: "tel", hint: "Shown as typed, for example 085 333 2115. Tapping it starts a call." },
  { key: "address", label: "Address", type: "text", hint: "Street, number, postcode and city on one line." },
  { key: "website", label: "Website", type: "text", hint: "For example www.localgifts.nl. Linked to the website." },
];

const schema = z.object({
  email: z.string().trim().min(1, "Required.").max(120, "Too long.").email("Not a valid email address."),
  phone: z.string().trim().min(1, "Required.").max(30, "Too long.").regex(/^\+?[0-9 ()-]{6,30}$/, "Use digits, spaces and an optional + only."),
  address: z.string().trim().min(1, "Required.").max(160, "Too long."),
  website: z.string().trim().min(1, "Required.").max(100, "Too long.").regex(/^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i, "Not a valid website address."),
});

const SERVER_FIELD_ERRORS = { required: "Required.", too_long: "Too long.", invalid: "Not valid." };

const fmt = (iso) => (iso ? new Date(iso).toLocaleString("en-NL", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : null);

export function SiteContactCard() {
  const { data, isLoading, isError } = useSiteContact();
  return (
    <section className="rounded-lg border border-border bg-surface p-5" data-testid="site-contact-card">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted">
          <Contact className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-charcoal">Contact details</h2>
          <p className="mt-1 text-sm text-muted-fg">
            Shown at the bottom of the Coming Soon page (Dutch and English) and in every Haarlem 30 invitation email sent from now on.
          </p>
          {isLoading && <p className="mt-3 text-sm text-muted-fg">Loading…</p>}
          {isError && <p role="alert" className="mt-3 text-sm text-red-600">The contact details could not be loaded.</p>}
          {data?.value && <ContactForm data={data} />}
        </div>
      </div>
    </section>
  );
}

function ContactForm({ data }) {
  const save = useSaveSiteContact();
  const [values, setValues] = useState(data.value);
  const [errors, setErrors] = useState({});
  const [saved, setSaved] = useState(false);
  const dirty = FIELDS.some(({ key }) => values[key] !== data.value[key]);

  const submit = (e) => {
    e.preventDefault();
    setSaved(false);
    const parsed = schema.safeParse(values);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [i.path[0], i.message])));
      return;
    }
    setErrors({});
    save.mutate(parsed.data, {
      onSuccess: () => setSaved(true),
      onError: (err) => {
        const d = err?.data;
        if (d?.field) setErrors({ [d.field]: SERVER_FIELD_ERRORS[d.code] ?? "Not valid." });
      },
    });
  };

  return (
    <form onSubmit={submit} noValidate className="mt-4 space-y-3" data-testid="site-contact-form">
      {FIELDS.map(({ key, label, type, hint }) => (
        <div key={key} className="space-y-1">
          <Label htmlFor={`site-contact-${key}`}>{label}</Label>
          <Input
            id={`site-contact-${key}`}
            type={type}
            value={values[key] ?? ""}
            onChange={(e) => { setSaved(false); setValues((v) => ({ ...v, [key]: e.target.value })); }}
            aria-invalid={!!errors[key]}
            aria-describedby={`site-contact-${key}-hint`}
            data-testid={`site-contact-${key}`}
          />
          <p id={`site-contact-${key}-hint`} className={`text-xs ${errors[key] ? "text-red-600" : "text-muted-fg"}`}>{errors[key] || hint}</p>
        </div>
      ))}
      {!data.saved && <p className="text-xs text-muted-fg">These are the standard details from the brief; nothing has been saved yet.</p>}
      {data.updated_at && <p className="text-xs text-muted-fg">Last changed {fmt(data.updated_at)}{data.updated_by ? ` by ${data.updated_by}` : ""}</p>}
      {save.isError && !save.error?.data?.field && <p role="alert" className="text-sm text-red-600">The contact details could not be saved. Nothing was changed.</p>}
      {saved && !save.isPending && <p role="status" className="text-sm text-charcoal" data-testid="site-contact-saved">Saved. The website shows it within a minute; emails use it from the next send.</p>}
      <Button type="submit" disabled={save.isPending || (!dirty && data.saved)} data-testid="site-contact-save">
        {save.isPending ? "Saving…" : "Save contact details"}
      </Button>
    </form>
  );
}
