"use client";

/**
 * Selected Mailbeheer: follow-up email (client, 1 Jan 2027). Repeats the business's current personal link with a short, editable
 * text, in the same email design. Only possible when the current link was sent by an invitation email from here.
 */
import { useMemo, useState } from "react";
import { Eye, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { usePreviewSelectedFollowUp, useReconcileSelectedFollowUp, useSelectedFollowUp } from "@/hooks/useSelectedHaarlem";
import { followUpError } from "../mail/mailErrors";
import { fieldErrors, followUpSchema } from "./followUpSchema";
import { FollowUpSendDialog } from "./FollowUpSendDialog";

const REASONS = {
  no_link: "This business has no active personal link. Send an invitation first; a follow-up repeats that link.",
  not_emailed: "The current link was not sent with an invitation email from this page, so it cannot be repeated. Send a new invitation instead.",
  link_unreadable: "The current link can no longer be read. Send a new invitation instead.",
  not_ready: "Follow-up emails are not available yet: the database update has not been applied.",
};
const STATUS = {
  sending: { label: "Sending", style: "border-amber-300 bg-amber-50 text-amber-800" },
  sent: { label: "Sent", style: "border-success/30 bg-success/10 text-success" },
  failed: { label: "Not sent", style: "border-red-200 bg-red-50 text-red-700" },
  unknown: { label: "Check needed", style: "border-amber-300 bg-amber-50 text-amber-800" },
};
const fmt = (iso) => (iso ? new Date(iso).toLocaleString("nl-NL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" }) : "");

export function FollowUpCard({ slug, manager }) {
  const q = useSelectedFollowUp(slug);
  const s = q.data;
  return (
    <section className="space-y-3 rounded-lg border border-border bg-surface p-4" data-testid="followup-card" aria-labelledby="followup-title">
      <h3 id="followup-title" className="text-sm font-semibold text-charcoal">Follow-up email</h3>
      <p className="text-xs text-muted-fg">A short reminder with the same personal link. The link and its end date stay the same.</p>
      {q.isLoading && <p className="text-sm text-muted-fg">Loading…</p>}
      {q.isError && <p role="alert" className="text-sm text-red-600">{followUpError(q.error)}</p>}
      {s && !s.available && <p role="status" className="rounded-md border border-border bg-muted p-3 text-sm text-charcoal" data-testid="followup-unavailable">{REASONS[s.reason] ?? REASONS.not_ready}</p>}
      {s?.available && <FollowUpForm key={`${slug}-${s.link.mail_version}`} slug={slug} state={s} />}
      {s && <FollowUpHistory slug={slug} history={s.history} manager={manager} />}
    </section>
  );
}

function FollowUpForm({ slug, state }) {
  const { link, defaults, limits } = state;
  const [values, setValues] = useState({ to: defaults.to, subject: defaults.subject, body: defaults.body });
  const [touched, setTouched] = useState(false);
  const [sending, setSending] = useState(false);
  const preview = usePreviewSelectedFollowUp();
  const schema = useMemo(() => followUpSchema(limits), [limits]);
  const errors = touched ? fieldErrors(schema, values) : {};
  const set = (k) => (e) => setValues((v) => ({ ...v, [k]: e.target.value }));
  const unknownOpen = state.history.some((h) => h.status === "sending" || h.status === "unknown");
  const check = (then) => { setTouched(true); if (!Object.keys(fieldErrors(schema, values)).length) then(); };

  return (
    <div className="space-y-3">
      <dl className="grid gap-1 text-sm sm:grid-cols-2" data-testid="followup-link">
        <div><dt className="text-xs text-muted-fg">Invitation sent</dt><dd className="text-charcoal">{fmt(link.sent_at) || "—"}{link.is_test ? <span className="ml-1 text-xs text-amber-800">Test</span> : null}</dd></div>
        <div><dt className="text-xs text-muted-fg">Link valid until</dt><dd className="text-charcoal">{fmtDate(link.expires_at)}</dd></div>
        {link.visits && (
          <div className="sm:col-span-2"><dt className="text-xs text-muted-fg">Visits to this link</dt>
            <dd className="text-charcoal" data-testid="followup-visits">
              {link.visits.count ? <><span>{link.visits.count}×</span> <span>· last</span> {fmt(link.visits.last_at)}</> : <span>Not opened yet</span>}
            </dd>
          </div>
        )}
      </dl>
      {state.replied_at && (
        <p role="status" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" data-testid="followup-replied">
          <span>This business already replied on</span> {fmt(state.replied_at)}. <span>Check the replies before sending a reminder.</span>
        </p>
      )}

      <div className="space-y-1">
        <Label htmlFor="fu-to">Recipient email</Label>
        <Input id="fu-to" type="email" value={values.to} onChange={set("to")} aria-invalid={!!errors.to} data-testid="followup-to" />
        {errors.to && <p className="text-xs text-red-600">{errors.to}</p>}
      </div>
      <div className="space-y-1">
        <div className="flex justify-between"><Label htmlFor="fu-subject">Subject</Label><span className="text-xs text-muted-fg">{values.subject.length}/{limits.subject}</span></div>
        <Input id="fu-subject" value={values.subject} maxLength={limits.subject} onChange={set("subject")} aria-invalid={!!errors.subject} data-testid="followup-subject" />
        {errors.subject && <p className="text-xs text-red-600">{errors.subject}</p>}
      </div>
      <div className="space-y-1">
        <div className="flex justify-between"><Label htmlFor="fu-body">Text</Label><span className="text-xs text-muted-fg">{values.body.length}/{limits.body}</span></div>
        <Textarea id="fu-body" rows={5} value={values.body} maxLength={limits.body} onChange={set("body")} aria-invalid={!!errors.body} data-testid="followup-body" />
        {errors.body && <p className="text-xs text-red-600">{errors.body}</p>}
        <p className="text-xs text-muted-fg">The button to the personal page and the contact details are added below this text.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => check(() => preview.mutate({ slug, subject: values.subject, body: values.body }))} disabled={preview.isPending} data-testid="followup-preview">
          <Eye className="size-4" aria-hidden="true" /> Preview
        </Button>
        <Button size="sm" className="ml-auto" onClick={() => check(() => setSending(true))} disabled={unknownOpen} data-testid="followup-send-open">
          <Send className="size-4" aria-hidden="true" /> Check and send
        </Button>
      </div>
      {unknownOpen && <p className="text-xs text-amber-800">A previous follow-up is still being sent or waits for a check.</p>}
      {preview.isError && <p role="alert" className="text-sm text-red-600">{followUpError(preview.error)}</p>}
      {preview.data?.preview && (
        <div className="overflow-hidden rounded-lg border border-border bg-black">
          <p className="truncate border-b border-white/10 bg-neutral-900 px-3 py-2 text-xs text-neutral-300" data-testid="followup-preview-subject">{preview.data.preview.subject}</p>
          <iframe title="Follow-up preview" sandbox="" srcDoc={preview.data.preview.html} className="h-[640px] w-full bg-black" data-testid="followup-preview-frame" />
        </div>
      )}
      {sending && <FollowUpSendDialog slug={slug} link={link} values={values} onClose={() => setSending(false)} />}
    </div>
  );
}

function FollowUpHistory({ slug, history, manager }) {
  const reconcile = useReconcileSelectedFollowUp();
  if (!history.length) return null;
  return (
    <div className="border-t border-border pt-3" data-testid="followup-history">
      <h4 className="mb-1 text-xs font-semibold text-muted-fg">Sent follow-ups</h4>
      <ul className="space-y-2">
        {history.map((h) => {
          const st = STATUS[h.status] ?? STATUS.sending;
          return (
            <li key={h.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${st.style}`}>{st.label}</span>
              <span className="text-charcoal">{h.recipient}</span>
              {h.is_test && <span className="text-xs text-amber-800">Test</span>}
              <span className="text-xs text-muted-fg">{fmt(h.created_at)}{h.sent_by ? <> · {h.sent_by}</> : null}</span>
              <span className="w-full truncate text-xs text-muted-fg">{h.subject}</span>
              {h.error && h.status !== "sent" && <span className="w-full text-xs text-red-700">{h.error}</span>}
              {h.status === "unknown" && (manager ? (
                <span className="flex w-full flex-wrap gap-2">
                  <Button size="sm" onClick={() => reconcile.mutate({ slug, id: h.id, outcome: "sent" })} disabled={reconcile.isPending} data-testid="followup-reconcile-sent">It was sent</Button>
                  <Button size="sm" variant="outline" onClick={() => reconcile.mutate({ slug, id: h.id, outcome: "not_sent" })} disabled={reconcile.isPending} data-testid="followup-reconcile-not-sent">It was not sent</Button>
                </span>
              ) : <span className="w-full text-xs text-amber-800">No clear answer from the mail service. A manager checks the Resend log.</span>)}
            </li>
          );
        })}
      </ul>
      {reconcile.isError && <p role="alert" className="mt-2 text-sm text-red-600">{followUpError(reconcile.error)}</p>}
    </div>
  );
}
