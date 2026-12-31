"use client";

/**
 * Client, 31 Dec 2026: the questions, answers and button texts on the Haarlem 30 ideas page, editable here. One set for all businesses,
 * in the "jullie" form (most businesses) and the "jij" form (invitations written to one person). Changes show on every personal page
 * right away, also on links already sent; the invitation emails themselves are not affected.
 */
import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useSaveSelectedPageTexts, useSelectedPageTexts } from "@/hooks/useSiteContent";

const FORMS = [
  { key: "plural", label: "Jullie form", hint: "Used for businesses addressed as jullie." },
  { key: "single", label: "Jij form", hint: "Used for invitations written to one person (jij)." },
];

const ERRORS = { required: "This text cannot be empty.", too_long: "This text is too long." };

const fmt = (iso) => (iso ? new Date(iso).toLocaleString("en-NL", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : null);

export function SelectedPageTextsEditor() {
  const { data, isLoading, isError } = useSelectedPageTexts();
  if (isLoading) return <p className="text-sm text-muted-fg">Loading…</p>;
  if (isError || !data?.value) return <p role="alert" className="text-sm text-red-600">The page texts could not be loaded.</p>;
  return <Editor data={data} />;
}

function Editor({ data }) {
  const save = useSaveSelectedPageTexts();
  const [form, setForm] = useState("plural");
  const [values, setValues] = useState(data.value);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);
  const canEdit = data.can_edit !== false;
  const dirty = JSON.stringify(values) !== JSON.stringify(data.value);
  const max = Object.fromEntries(data.fields.map((f) => [f.key, f.max]));

  const change = (key, value) => {
    setSaved(false);
    setError(null);
    setValues((v) => ({ ...v, [form]: { ...v[form], [key]: value } }));
  };

  const submit = (e) => {
    e.preventDefault();
    setSaved(false);
    for (const { key: f } of FORMS) {
      for (const field of data.fields) {
        const value = (values[f][field.key] ?? "").trim();
        if (!value || value.length > field.max) {
          setForm(f);
          setError({ form: f, field: field.key, code: value ? "too_long" : "required" });
          return;
        }
      }
    }
    setError(null);
    save.mutate(values, {
      onSuccess: () => setSaved(true),
      onError: (err) => { if (err?.data?.field) { setForm(err.data.form); setError(err.data); } },
    });
  };

  const fieldError = (key) => (error && error.form === form && error.field === key ? ERRORS[error.code] ?? "Not valid." : null);

  return (
    <form onSubmit={submit} noValidate className="space-y-4" data-testid="page-texts-form">
      <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm text-muted-fg">
        <p>Write <strong className="text-charcoal">**text**</strong> for bold text and leave an empty line to start a new paragraph.</p>
        <p className="mt-1"><strong className="text-charcoal">{"{vraag}"}</strong> in an answer shows the business&apos;s own question (edited per business in Invitation emails). Remove it to leave that question out.</p>
      </div>

      <div className="flex flex-wrap items-center gap-2" role="tablist">
        {FORMS.map((f) => (
          <Button key={f.key} type="button" size="sm" variant={form === f.key ? "default" : "outline"} role="tab" aria-selected={form === f.key} onClick={() => setForm(f.key)} data-testid={`page-texts-tab-${f.key}`}>
            {f.label}
          </Button>
        ))}
        {canEdit && (
          <Button type="button" size="sm" variant="ghost" className="ml-auto" onClick={() => { setSaved(false); setError(null); setValues((v) => ({ ...v, [form]: { ...data.defaults[form] } })); }} data-testid="page-texts-reset">
            <RotateCcw className="size-4" aria-hidden="true" /> Original texts
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-fg">{FORMS.find((f) => f.key === form).hint}</p>

      <div className="space-y-3">
        {data.fields.map((field) => {
          const id = `page-text-${form}-${field.key}`;
          const value = values[form][field.key] ?? "";
          const err = fieldError(field.key);
          const common = {
            id, value, disabled: !canEdit, "aria-invalid": !!err, "aria-describedby": `${id}-hint`, "data-testid": `page-text-${field.key}`,
            onChange: (e) => change(field.key, e.target.value),
          };
          return (
            <div key={field.key} className="space-y-1">
              <Label htmlFor={id}>{field.label}</Label>
              {field.multiline ? <Textarea {...common} rows={field.max > 500 ? 5 : 3} /> : <Input {...common} />}
              <p id={`${id}-hint`} className={`text-xs ${err ? "text-red-600" : "text-muted-fg"}`}>{err || `${value.length} / ${max[field.key]}`}</p>
            </div>
          );
        })}
      </div>

      {!canEdit && <p className="text-sm text-muted-fg">Only a manager can change these texts.</p>}
      {data.updated_at && <p className="text-xs text-muted-fg">Last changed {fmt(data.updated_at)}{data.updated_by ? ` by ${data.updated_by}` : ""}</p>}
      {save.isError && !save.error?.data?.field && (
        <p role="alert" className="text-sm text-red-600">{save.error?.data?.error === "manager_required" ? "Only a manager can change these texts." : "The texts could not be saved. Nothing was changed."}</p>
      )}
      {saved && !save.isPending && <p role="status" className="text-sm text-charcoal" data-testid="page-texts-saved">Saved. The personal pages show the new texts within a minute.</p>}
      {canEdit && (
        <Button type="submit" disabled={save.isPending || (!dirty && data.saved)} data-testid="page-texts-save">
          {save.isPending ? "Saving…" : "Save page texts"}
        </Button>
      )}
    </form>
  );
}
