"use client";

/**
 * Selected · Haarlem 30 · Mailbeheer (client package, 30 Dec 2026): per business, edit the invitation email, both gifts with their
 * stories and the page texts; preview the email and the page; send the personal invitation from here. The design (layout, images,
 * colours) is fixed: only the texts change. A sent email gets its own personal link, which shows exactly the texts that were sent.
 */
import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Eye, Mail, RefreshCw, RotateCcw, Save, Send } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { MailFields } from "@/components/admin/selected/mail/MailFields";
import { MailSendDialog } from "@/components/admin/selected/mail/MailSendDialog";
import { mailError } from "@/components/admin/selected/mail/mailErrors";
import { FollowUpCard } from "@/components/admin/selected/followup/FollowUpCard";
import {
  usePreviewSelectedMail, useReconcileSelectedMail, useSaveSelectedMail, useSelectedInvitations, useSelectedMail,
} from "@/hooks/useSelectedHaarlem";
import { selectedService } from "@/services/selectedService";

const STATUS = {
  new: { label: "Not saved yet", style: "border-border bg-muted text-muted-fg" },
  draft: { label: "Draft", style: "border-border bg-muted text-charcoal" },
  sending: { label: "Sending", style: "border-amber-300 bg-amber-50 text-amber-800" },
  sent: { label: "Sent", style: "border-success/30 bg-success/10 text-success" },
  failed: { label: "Not sent", style: "border-red-200 bg-red-50 text-red-700" },
  unknown: { label: "Check needed", style: "border-amber-300 bg-amber-50 text-amber-800" },
};
const fmt = (iso) => (iso ? new Date(iso).toLocaleString("nl-NL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");

export default function SelectedMailPage() {
  return (
    <Suspense fallback={null}>
      <MailScreen />
    </Suspense>
  );
}

function StatusBadge({ status, testId }) {
  const s = STATUS[status] ?? STATUS.draft;
  return <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${s.style}`} data-testid={testId}>{s.label}</span>;
}

function MailScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const list = useSelectedInvitations();
  const rows = list.data?.invitations ?? [];
  const slug = params.get("zaak") || rows[0]?.slug || null;
  const mail = useSelectedMail(slug);
  const m = mail.data?.mail;
  const manager = list.data?.me?.manager !== false;
  const choose = (s) => router.replace(`/lg-admin/selected/mail?zaak=${encodeURIComponent(s)}`, { scroll: false });

  return (
    <>
      <PageHeader title="Invitation emails" description="Edit, preview and send the personal invitation email for each Haarlem 30 business." />
      <div className="space-y-4 p-4 sm:p-6">
        <Link href="/lg-admin/selected" className="inline-flex items-center gap-1 text-sm text-muted-fg hover:text-charcoal">
          <ArrowLeft className="size-4" aria-hidden="true" /> Haarlem 30 invitations
        </Link>
        <p className="text-sm text-muted-fg">
          The layout, images and colours stay as designed: only the texts change. Your changes are used in the email and on the business&apos;s
          personal page. Each email you send gets its own personal link, valid for 60 days; sending again stops the previous link.
        </p>
        {list.isError && <p role="alert" className="text-sm text-red-600">The businesses could not be loaded.</p>}

        <div className="grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
          <nav aria-label="Businesses" className="max-h-[40vh] overflow-y-auto rounded-lg border border-border bg-surface lg:max-h-[calc(100vh-12rem)]" data-testid="mail-business-list">
            <ul>
              {rows.map((r) => {
                const st = list.data?.mail?.[r.slug]?.status;
                return (
                  <li key={r.slug}>
                    <button type="button" onClick={() => choose(r.slug)} aria-current={r.slug === slug ? "page" : undefined}
                      className={`flex w-full items-center justify-between gap-2 border-b border-border px-3 py-2 text-left text-sm last:border-0 ${r.slug === slug ? "bg-muted font-medium text-charcoal" : "text-charcoal hover:bg-muted/60"}`}
                      data-testid={`mail-pick-${r.slug}`}>
                      <span className="truncate"><span className="text-muted-fg">{r.candidate_id}</span> {r.name}</span>
                      {st && st !== "draft" && <StatusBadge status={st} />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          <section className="min-w-0 space-y-4">
            {mail.isLoading && <p className="text-sm text-muted-fg">Loading…</p>}
            {mail.isError && <p role="alert" className="text-sm text-red-600">{mail.error?.data?.error === "not_assigned" ? "This business is not assigned to you." : "The email could not be loaded. The database update may not have been applied yet."}</p>}
            {m && <Editor key={`${m.slug}-${m.version}`} mail={m} manager={manager} />}
          </section>
        </div>
      </div>
    </>
  );
}

async function openPagePreview(slug, version, hash) {
  const win = window.open("", "_blank");
  if (!win) return false;
  try {
    const { url } = await selectedService.mailPagePreview(slug, version);
    win.opener = null;
    win.location.href = `${url}${hash}`;
    return true;
  } catch {
    win.close();
    return false;
  }
}

function Editor({ mail, manager }) {
  const [values, setValues] = useState(mail.values);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState(null);
  const save = useSaveSelectedMail();
  const preview = usePreviewSelectedMail();
  const reconcile = useReconcileSelectedMail();
  const dirty = useMemo(() => Object.keys(values).some((k) => values[k] !== mail.values[k]), [values, mail.values]);
  const locked = !mail.editable;
  const { mutate: runPreview } = preview;

  // The email preview opens with the stored texts; afterwards it refreshes on request.
  useEffect(() => { runPreview({ slug: mail.slug, values: mail.values }); }, [runPreview, mail.slug, mail.values]);

  const onChange = (key, value) => { setNotice(null); setValues((v) => ({ ...v, [key]: value })); };
  const onSave = () => save.mutate({ slug: mail.slug, version: mail.version, values }, { onSuccess: () => setNotice("saved") });
  const resetTexts = () => { setNotice(null); setValues({ ...mail.defaults, to: values.to }); };
  const page = async (hash) => setNotice((await openPagePreview(mail.slug, mail.version, hash)) ? null : "popup");
  const canSend = !dirty && !locked && mail.version > 0 && ["draft", "failed"].includes(mail.status) && !!mail.values.to;

  return (
    <div className="space-y-4" data-testid="mail-editor">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold text-charcoal" data-testid="mail-business-name">{mail.name}</h2>
        <StatusBadge status={mail.status} testId="mail-status" />
        {mail.version > 0 && <span className="text-xs text-muted-fg"><span>Version</span> {mail.version}{mail.saved_by ? <> · <span>saved by</span> {mail.saved_by}</> : null}</span>}
      </div>

      {mail.status === "unknown" && (
        <div className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="status" data-testid="mail-unknown">
          <p>The mail service gave no clear answer for the last send. Check the Resend log for this recipient before doing anything else.</p>
          {manager ? (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => reconcile.mutate({ slug: mail.slug, version: mail.version, outcome: "sent" })} disabled={reconcile.isPending} data-testid="mail-reconcile-sent">
                It was sent: activate the link
              </Button>
              <Button size="sm" variant="outline" onClick={() => reconcile.mutate({ slug: mail.slug, version: mail.version, outcome: "not_sent" })} disabled={reconcile.isPending} data-testid="mail-reconcile-not-sent">
                It was not sent
              </Button>
            </div>
          ) : <p>A manager records the result.</p>}
          {reconcile.isError && <p role="alert" className="text-red-600">{mailError(reconcile.error)}</p>}
        </div>
      )}
      {mail.status === "sending" && <p role="status" className="text-sm text-amber-800">This email is being sent right now.</p>}
      {mail.copied_from && mail.status !== "sent" && (
        <div role="status" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" data-testid="mail-copied-from">
          <p className="font-medium"><span>Texts copied from</span> {mail.copied_from}</p>
          <p>This business was added based on another business. Check every text, including the greeting, the introduction and both gifts, before sending.</p>
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
        <div className="space-y-4">
          <MailFields fields={mail.fields} values={values} onChange={onChange} disabled={locked} hasPrintProof={mail.has_print_proof} />

          <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-2 border-t border-border bg-background/95 py-3 backdrop-blur">
            <Button onClick={onSave} disabled={!dirty || locked || save.isPending} data-testid="mail-save">
              <Save className="size-4" aria-hidden="true" /> {save.isPending ? "Saving…" : "Save"}
            </Button>
            <Button variant="outline" onClick={resetTexts} disabled={locked} data-testid="mail-reset">
              <RotateCcw className="size-4" aria-hidden="true" /> Original texts
            </Button>
            <Button className="ml-auto" onClick={() => setSending(true)} disabled={!canSend} data-testid="mail-send-open">
              <Send className="size-4" aria-hidden="true" /> Check and send
            </Button>
          </div>
          {dirty && <p className="text-xs text-muted-fg" data-testid="mail-unsaved">Unsaved changes. Save before previewing the page or sending.</p>}
          {!dirty && !mail.values.to && !locked && <p className="text-xs text-muted-fg">Fill in the recipient email to send.</p>}
          {notice === "saved" && <p role="status" className="text-sm text-success" data-testid="mail-saved">Saved.</p>}
          {notice === "popup" && <p role="alert" className="text-sm text-red-600">The preview could not be opened. Allow pop-ups for this site and try again.</p>}
          {save.isError && <p role="alert" className="text-sm text-red-600" data-testid="mail-save-error">{mailError(save.error)}</p>}
        </div>

        <aside className="space-y-3" aria-label="Preview">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => preview.mutate({ slug: mail.slug, values })} disabled={preview.isPending} data-testid="mail-preview-refresh">
              <RefreshCw className="size-4" aria-hidden="true" /> Refresh email preview
            </Button>
            <Button size="sm" variant="outline" onClick={() => page("#ideeen")} disabled={dirty} data-testid="mail-page-ideas">
              <Eye className="size-4" aria-hidden="true" /> View ideas
            </Button>
            <Button size="sm" variant="outline" onClick={() => page("#bellen")} disabled={dirty} data-testid="mail-page-reply">
              <Eye className="size-4" aria-hidden="true" /> View reply page
            </Button>
          </div>
          {preview.isError && <p role="alert" className="text-sm text-red-600" data-testid="mail-preview-error">{mailError(preview.error)}</p>}
          {preview.data?.preview && (
            <div className="overflow-hidden rounded-lg border border-border bg-black">
              <p className="flex items-center gap-1.5 border-b border-white/10 bg-neutral-900 px-3 py-2 text-xs text-neutral-300">
                <Mail className="size-3.5" aria-hidden="true" /> <span className="truncate" data-testid="mail-preview-subject">{preview.data.preview.subject}</span>
              </p>
              <iframe title="Email preview" sandbox="" srcDoc={preview.data.preview.html} className="h-[720px] w-full bg-black" data-testid="mail-preview-frame" />
            </div>
          )}
        </aside>
      </div>

      {mail.history.length > 0 && (
        <div className="rounded-lg border border-border bg-surface" data-testid="mail-history">
          <h3 className="border-b border-border px-3 py-2 text-sm font-semibold text-charcoal">Sent emails</h3>
          <ul>
            {mail.history.map((h) => (
              <li key={h.version} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-3 py-2 text-sm last:border-0">
                <StatusBadge status={h.status} />
                <span className="text-charcoal">{h.recipient}</span>
                {h.is_test && <span className="text-xs text-amber-800">Test</span>}
                <span className="text-xs text-muted-fg">{fmt(h.accepted_at || h.claimed_at)}{h.sent_by ? <> · {h.sent_by}</> : null}</span>
                <span className="text-xs text-muted-fg">{h.gifts.join(" / ")}</span>
                {h.error && h.status !== "sent" && <span className="w-full text-xs text-red-700">{h.error}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <FollowUpCard slug={mail.slug} manager={manager} />

      {sending && <MailSendDialog mail={mail} onClose={() => setSending(false)} />}
    </div>
  );
}
