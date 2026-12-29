"use client";

/**
 * Selected · Haarlem 30 (client, 29 Dec 2026): staff record a reply themselves (a phone call, an email, a visit) for one business.
 * It shows next to the online replies. Contact details are erased automatically 90 days after the last contact with the business,
 * or right away with "Delete contact details now".
 */
import { useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useEraseSelectedContacts, useRecordSelectedContact } from "@/hooks/useSelectedHaarlem";

export const CHANNELS = { phone: "Phone call", email: "Email", visit: "Visit", other: "Other" };
export const OUTCOMES = {
  interested: "Interested",
  callback: "Call back later",
  more_info: "Wants more information",
  not_now: "Not now",
  declined: "Not interested",
  other: "Other",
};
const ERRORS = {
  invalid_phone: "Check the phone number.",
  invalid_email: "Check the email address.",
  invalid_date: "Choose a date in the past year, not in the future.",
  not_assigned: "This business is not assigned to you.",
};

const pad = (n) => String(n).padStart(2, "0");
const localNow = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const schema = z.object({
  channel: z.enum(Object.keys(CHANNELS)),
  outcome: z.enum(Object.keys(OUTCOMES)),
  occurred_at: z.string().min(1),
  contact_name: z.string().max(80),
  contact_phone: z.string().max(30).refine((v) => !v.trim() || /^\+?[\d ().-]{6,30}$/.test(v.trim()), "invalid_phone"),
  contact_email: z.string().max(254).refine((v) => !v.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()), "invalid_email"),
  note: z.string().max(2000),
  is_test: z.boolean(),
});
const fmtDate = (iso) => new Date(iso).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" });
// Buttons, not a native <select>: the Admin's Dutch translation works on page text, and option labels are not translated.
function Choice({ label, options, value, onChange, testid }) {
  return (
    <div className="space-y-1 sm:col-span-2" role="radiogroup" aria-label={label}>
      <p className="text-sm font-medium text-charcoal">{label}</p>
      <div className="flex flex-wrap gap-1.5" data-testid={testid}>
        {Object.entries(options).map(([k, text]) => (
          <Button key={k} type="button" size="sm" variant={value === k ? "default" : "outline"} role="radio" aria-checked={value === k} onClick={() => onChange(k)} data-testid={`${testid}-${k}`}>
            {text}
          </Button>
        ))}
      </div>
    </div>
  );
}

export function ContactDialog({ row, onClose }) {
  const record = useRecordSelectedContact();
  const erase = useEraseSelectedContacts();
  const [form, setForm] = useState({
    channel: "phone", outcome: "interested", occurred_at: localNow(), contact_name: "", contact_phone: "", contact_email: "", note: "", is_test: false,
  });
  const [localError, setLocalError] = useState(null);
  const [confirmErase, setConfirmErase] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  const save = () => {
    const parsed = schema.safeParse(form);
    if (!parsed.success) { setLocalError(parsed.error.issues[0]?.message ?? "invalid"); return; }
    setLocalError(null);
    const at = new Date(form.occurred_at);
    record.mutate({ slug: row.slug, ...parsed.data, occurred_at: Number.isNaN(at.getTime()) ? null : at.toISOString() }, { onSuccess: onClose });
  };
  const code = localError ?? record.error?.data?.error;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg" data-testid="selected-contact-dialog">
        <DialogHeader>
          <DialogTitle>Record a reply</DialogTitle>
          <DialogDescription>{row.name}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <Choice label="How" options={CHANNELS} value={form.channel} onChange={(v) => setForm((f) => ({ ...f, channel: v }))} testid="selected-contact-channel" />
          <Choice label="Outcome" options={OUTCOMES} value={form.outcome} onChange={(v) => setForm((f) => ({ ...f, outcome: v }))} testid="selected-contact-outcome" />
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="sc-at">When</Label>
            <Input id="sc-at" type="datetime-local" value={form.occurred_at} max={localNow()} onChange={set("occurred_at")} data-testid="selected-contact-at" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sc-name">Contact name</Label>
            <Input id="sc-name" value={form.contact_name} maxLength={80} onChange={set("contact_name")} data-testid="selected-contact-name" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sc-phone">Phone</Label>
            <Input id="sc-phone" type="tel" value={form.contact_phone} maxLength={30} onChange={set("contact_phone")} data-testid="selected-contact-phone" />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="sc-email">Email</Label>
            <Input id="sc-email" type="email" value={form.contact_email} maxLength={254} onChange={set("contact_email")} data-testid="selected-contact-email" />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="sc-note">What was said</Label>
            <Textarea id="sc-note" rows={3} value={form.note} maxLength={2000} onChange={set("note")} data-testid="selected-contact-note" />
          </div>
          <label className="flex items-center gap-2 text-sm text-charcoal sm:col-span-2">
            <input type="checkbox" checked={form.is_test} onChange={set("is_test")} data-testid="selected-contact-test" />
            <span>Test record (fictional details, deleted with the test data)</span>
          </label>
        </div>

        <p className="text-xs text-muted-fg">
          Contact details are deleted automatically 90 days after the last contact with this business. Recording a reply does not create an account, listing or payment, and does not count as the offer conversation.
        </p>
        {code && <p role="alert" className="text-sm text-red-600">{ERRORS[code] ?? "Could not save. Nothing was changed."}</p>}

        <DialogFooter className="gap-2 sm:justify-between">
          <Button variant="ghost" onClick={() => setConfirmErase(true)} data-testid="selected-erase-open">Delete contact details now</Button>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button onClick={save} disabled={record.isPending} data-testid="selected-contact-save">{record.isPending ? "Saving…" : "Save reply"}</Button>
          </div>
        </DialogFooter>

        {confirmErase && (
          <div className="space-y-2 rounded-md border border-red-200 bg-red-50 p-3" data-testid="selected-erase-confirm-box">
            <p className="text-sm text-charcoal">
              Delete all names, email addresses, phone numbers, call times, comments and internal notes stored for this business? The replies themselves (ideas and status) stay. This cannot be undone.
            </p>
            {erase.isError && <p role="alert" className="text-sm text-red-600">Could not delete. Try again.</p>}
            {erase.isSuccess && <p role="status" className="text-sm text-charcoal" data-testid="selected-erased">Contact details deleted.</p>}
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => { setConfirmErase(false); erase.reset(); }}>Close</Button>
              <Button size="sm" variant="destructive" disabled={erase.isPending || erase.isSuccess} onClick={() => erase.mutate(row.slug)} data-testid="selected-erase-confirm">
                {erase.isPending ? "Deleting…" : "Delete contact details"}
              </Button>
            </div>
          </div>
        )}
        {row.erase_after && <p className="text-xs text-muted-fg"><span>Contact details kept until</span> {fmtDate(row.erase_after)}</p>}
      </DialogContent>
    </Dialog>
  );
}
