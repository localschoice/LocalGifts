"use client";

/**
 * Direct client request (2026-09-16) — Review Detail for a single
 * business profile-change request. Approving writes `proposed_fields`
 * onto the real `locations` row for the first time (see
 * services/locationProfileChange.service.js:approveChangeRequest) —
 * everything the business sees as its "current" identity elsewhere in the
 * app stays the OLD values until that happens.
 */
import { useState } from "react";
import { useParams, usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Loader2, CheckCircle2, XCircle, MessageSquareWarning } from "lucide-react";
import {
  useProfileChangeDetail, useApproveProfileChange, useRejectProfileChange, useRequestProfileChangeUpdates,
} from "@/hooks/useProfileChanges";
import { getAdminBasePath } from "@/lib/adminPortal";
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

export default function ProfileChangeDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const queueHref = getAdminBasePath(usePathname()) + "/profile-changes";
  const { data, isLoading, error } = useProfileChangeDetail(id);

  const approve = useApproveProfileChange(id);
  const reject = useRejectProfileChange(id);
  const requestChanges = useRequestProfileChangeUpdates(id);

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
      await approve.mutateAsync(data.updated_at);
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
      // Direct user request (2026-09-16) — rejecting is a terminal action,
      // nothing left to do on this request's own detail page, so it goes
      // straight back to the queue instead of sitting on a now-resolved page.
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
        title={data.location?.name ?? "Business profile change"}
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
        formId="reject-profile-change-form"
        isSubmitting={reject.isPending}
        submitLabel="Reject"
      >
        <form id="reject-profile-change-form" onSubmit={submitReject} className="space-y-3">
          <p className="text-sm text-muted-fg">The business keeps its current details — nothing changes on their live profile. An optional note is shown to them.</p>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note for the business" rows={3} />
        </form>
      </FormDialog>

      <FormDialog
        open={requestChangesOpen}
        onOpenChange={setRequestChangesOpen}
        title="Request changes"
        formId="request-changes-profile-change-form"
        isSubmitting={requestChanges.isPending}
        submitLabel="Send"
      >
        <form id="request-changes-profile-change-form" onSubmit={submitRequestChanges} className="space-y-3">
          <p className="text-sm text-muted-fg">The business will see this note and can resubmit — nothing on their live profile changes yet.</p>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="What needs to change before this can be approved?" rows={3} required />
        </form>
      </FormDialog>
    </>
  );
}
