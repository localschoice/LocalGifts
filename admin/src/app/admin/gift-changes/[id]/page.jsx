"use client";

/**
 * Pre-launch QA fix (point 7) — Review Detail for a single Gift
 * material-change request. Approving writes `proposed_fields` onto the
 * real `gifts` row for the first time (see
 * services/giftChange.service.js:approveChangeRequest) — everything a
 * customer sees/pays as this Gift's "current" terms elsewhere in the app
 * stays the OLD values until that happens. Mirrors
 * /admin/profile-changes/[id] exactly.
 */
import TranslationConfirm from "@/components/admin/TranslationConfirm";
import { useState } from "react";
import { useParams, usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Loader2, CheckCircle2, XCircle, MessageSquareWarning } from "lucide-react";
import { getAdminBasePath } from "@/lib/adminPortal";
import {
  useGiftChangeDetail, useApproveGiftChange, useRejectGiftChange, useRequestGiftChangeUpdates,
} from "@/hooks/useGiftChanges";
import PageHeader from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import FormDialog from "@/components/ui/form-dialog";
import ReviewFieldValue, { REVIEW_FIELD_LABELS } from "@/components/admin/ReviewFieldValue";

function FieldDiffTable({ previous, proposed }) {
  const keys = Object.keys(proposed ?? {});
  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-border bg-surface-muted text-xs font-medium uppercase tracking-wide text-muted-fg">
            <th className="px-4 py-2.5">Field</th>
            <th className="px-4 py-2.5">Current</th>
            <th className="px-4 py-2.5">Proposed</th>
          </tr>
        </thead>
        <tbody>
          {keys.map((key) => (
            <tr key={key} className="border-b border-border last:border-0">
              <td className="px-4 py-2.5 align-top font-medium text-charcoal">{REVIEW_FIELD_LABELS[key] ?? key}</td>
              <td className="px-4 py-2.5 align-top text-muted-fg"><ReviewFieldValue field={key} value={previous?.[key]} /></td>
              <td className="px-4 py-2.5 align-top font-medium text-charcoal"><ReviewFieldValue field={key} value={proposed?.[key]} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function GiftChangeDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const queueHref = getAdminBasePath(usePathname()) + "/gift-changes";
  const { data, isLoading, error } = useGiftChangeDetail(id);

  const approve = useApproveGiftChange(id);
  const [translationsOk, setTranslationsOk] = useState(false); // A5: needed when the change touches Gift text
  const reject = useRejectGiftChange(id);
  const requestChanges = useRequestGiftChangeUpdates(id);

  const [rejectOpen, setRejectOpen] = useState(false);
  const [requestChangesOpen, setRequestChangesOpen] = useState(false);
  const [note, setNote] = useState("");
  const [actionError, setActionError] = useState("");

  if (isLoading) return <div className="flex items-center justify-center p-16"><Loader2 className="animate-spin text-muted-fg" size={24} /></div>;
  if (error || !data) return <div className="p-6 text-sm text-destructive">Could not load this request.</div>;

  const isActive = data.status === "pending" || data.status === "changes_requested";

  async function handleApprove() {
    setActionError("");
    try {
      await approve.mutateAsync({ expectedUpdatedAt: data.updated_at, translationsConfirmed: translationsOk });
    } catch (err) {
      setActionError(err?.message ?? "Could not approve this request.");
    }
  }

  async function submitReject(e) {
    e.preventDefault();
    setActionError("");
    try {
      await reject.mutateAsync(note.trim() || null);
      setRejectOpen(false);
      setNote("");
      router.push(queueHref);
    } catch (err) {
      setActionError(err?.message ?? "Could not reject this request.");
    }
  }

  async function submitRequestChanges(e) {
    e.preventDefault();
    setActionError("");
    try {
      await requestChanges.mutateAsync(note.trim());
      setRequestChangesOpen(false);
      setNote("");
    } catch (err) {
      setActionError(err?.message ?? "Could not send this request.");
    }
  }

  return (
    <>
      <PageHeader
        title={data.gift?.title_en || data.gift?.title_nl || "Gift change"}
        description={data.partner?.email}
        actions={
          <Button variant="outline" size="sm" render={<Link href={queueHref} />} nativeButton={false} className="cursor-pointer gap-1.5">
            <ArrowLeft size={14} /> Back to queue
          </Button>
        }
      />

      <div className="space-y-5 p-6 max-w-3xl">
        {actionError && (
          <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{actionError}</div>
        )}

        <FieldDiffTable previous={data.previous_fields} proposed={data.proposed_fields} />

        {data.decision_note && (
          <div className="rounded-lg border border-orange-200 bg-orange-50 p-3 text-sm text-orange-800">
            <p className="text-xs font-semibold uppercase tracking-wide">Note on file</p>
            <p className="mt-1">{data.decision_note}</p>
          </div>
        )}

        {isActive && ['title_nl', 'title_en', 'description_nl', 'description_en', 'offer_conditions_nl', 'offer_conditions_en'].some((f) => f in (data.proposed_fields ?? {})) && (
          <TranslationConfirm checked={translationsOk} onChange={setTranslationsOk} hint="This change touches Gift text. Approving applies it; correct the NL / EN text on the Gift's admin page if needed." />
        )}
        {isActive ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={approve.isPending} onClick={handleApprove} className="cursor-pointer gap-1.5 bg-success text-white hover:bg-success/90">
              <CheckCircle2 size={14} /> Approve
            </Button>
            <Button size="sm" variant="outline" disabled={requestChanges.isPending} onClick={() => setRequestChangesOpen(true)} className="cursor-pointer gap-1.5">
              <MessageSquareWarning size={14} /> Request changes
            </Button>
            <Button size="sm" variant="outline" disabled={reject.isPending} onClick={() => setRejectOpen(true)} className="cursor-pointer gap-1.5 text-destructive hover:bg-destructive/10">
              <XCircle size={14} /> Reject
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-fg">This request was already {data.status}.</p>
        )}
      </div>

      <FormDialog
        open={rejectOpen}
        onOpenChange={setRejectOpen}
        title="Reject these changes?"
        formId="reject-gift-change-form"
        isSubmitting={reject.isPending}
        submitLabel="Reject"
      >
        <form id="reject-gift-change-form" onSubmit={submitReject} className="space-y-3">
          <p className="text-sm text-muted-fg">The Gift keeps its current terms — nothing changes for customers. An optional note is shown to the business.</p>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note for the business" rows={3} />
        </form>
      </FormDialog>

      <FormDialog
        open={requestChangesOpen}
        onOpenChange={setRequestChangesOpen}
        title="Request changes"
        formId="request-changes-gift-change-form"
        isSubmitting={requestChanges.isPending}
        submitLabel="Send"
      >
        <form id="request-changes-gift-change-form" onSubmit={submitRequestChanges} className="space-y-3">
          <p className="text-sm text-muted-fg">The business will see this note and can resubmit — nothing changes for customers yet.</p>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="What needs to change before this can be approved?" rows={3} required />
        </form>
      </FormDialog>
    </>
  );
}
