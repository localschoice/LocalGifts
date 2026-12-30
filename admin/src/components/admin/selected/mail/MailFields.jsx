"use client";

/**
 * Selected Mailbeheer: the editable texts of one business, in four groups (email, gift 1, gift 2, page). The server sends the
 * field list (key, max length, group); the labels here are the Admin's English copy, translated by the Admin dictionary.
 * Every field is one line; long fields get a text box that wraps but does not accept line breaks.
 */
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";

export const FIELD_LABELS = {
  to: "Recipient email",
  subject: "Subject",
  "invitation.greeting": "Greeting",
  "invitation.intro": "Personal text",
  "invitation.cta": "Text on the red button",
  "invitation.sender": "Name below the email",
  "invitation.signature": "Role or team",
  "gift.name": "Gift name",
  "gift.text": "What does the recipient get?",
  "story.title": "Title of the idea",
  "story.q": "Question on the street",
  "story.detail": "What do we film?",
  "story.ending": "How does it end?",
  "invitation.subtitle": "Heading above the ideas",
  "invitation.context": "Introduction to the ideas",
  "invitation.ask": "Question to the owner",
  "invitation.when": "Question about availability",
  "invitation.noteExample": "Example for extra wishes",
};
export const labelFor = (key) => FIELD_LABELS[key] ?? FIELD_LABELS[key.replace(/^proposals\.\d\./, "")] ?? key;

export const GROUPS = [
  { key: "mail", title: "Email" },
  { key: "gift1", title: "Gift 1" },
  { key: "gift2", title: "Gift 2" },
  { key: "page", title: "Page" },
];

const idFor = (key) => `mail-${key.replaceAll(".", "-")}`;

function Field({ field, value, onChange, disabled }) {
  const long = field.max > 100;
  const over = value.length > field.max;
  const common = {
    id: idFor(field.key),
    value,
    disabled,
    maxLength: field.max,
    "aria-describedby": `${idFor(field.key)}-count`,
    "data-testid": `mail-field-${field.key}`,
    onChange: (e) => onChange(field.key, e.target.value.replace(/[\r\n]+/g, " ")),
  };
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <Label htmlFor={idFor(field.key)}>{labelFor(field.key)}</Label>
        <span id={`${idFor(field.key)}-count`} className={`text-xs tabular-nums ${over ? "text-red-600" : "text-muted-fg"}`}>
          {value.length}/{field.max}
        </span>
      </div>
      {long ? (
        <Textarea {...common} rows={field.max > 250 ? 4 : 3} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} />
      ) : (
        <Input {...common} type={field.key === "to" ? "email" : "text"} autoComplete="off" />
      )}
    </div>
  );
}

export function MailFields({ fields, values, onChange, disabled, hasPrintProof }) {
  return (
    <div className="space-y-6">
      {GROUPS.map((g) => {
        const list = fields.filter((f) => f.group === g.key);
        if (!list.length) return null;
        return (
          <fieldset key={g.key} className="space-y-3 rounded-lg border border-border bg-surface p-4" data-testid={`mail-group-${g.key}`}>
            <legend className="px-1 text-sm font-semibold text-charcoal">{g.title}</legend>
            {list.map((f) => (
              <Field key={f.key} field={f} value={values[f.key] ?? ""} onChange={onChange} disabled={disabled} />
            ))}
            {g.key === "page" && hasPrintProof && (
              <div className="space-y-1">
                <p className="text-sm font-medium text-charcoal">Try a text on the bar</p>
                <p className="text-xs text-muted-fg">The page shows a field where the owner can try a short text on the chocolate bar.</p>
                <div className="flex gap-2" role="group" aria-label="Try a text on the bar">
                  {[["yes", "Show"], ["no", "Hide"]].map(([v, label]) => (
                    <Button key={v} type="button" size="sm" variant={values.printProof === v ? "default" : "outline"} aria-pressed={values.printProof === v}
                      disabled={disabled} onClick={() => onChange("printProof", v)} data-testid={`mail-print-proof-${v}`}>
                      {label}
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </fieldset>
        );
      })}
    </div>
  );
}
