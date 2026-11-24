"use client";

/**
 * A4 Menu Review detail (screens 17 and 21). Reviews one frozen revision. The decision carries that revision's content hash, so it can only
 * apply to what is on screen. The button reads "Approve" whether or not the business is LIVE: approving never promises publication, and
 * the outcome message says what actually happened. Never activates a business.
 */
import { useState } from "react";
import { useParams, usePathname } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Loader2, MessageSquareWarning } from "lucide-react";
import { useApproveMenuReview, useMenuReviewDetail, useRequestMenuChanges } from "@/hooks/useMenuReviews";
import { getAdminBasePath } from "@/lib/adminPortal";
import PageHeader from "@/components/admin/PageHeader";
import { MenuContent, MenuStatusBadge, compareMenus, formatCents } from "@/components/admin/MenuReviewParts";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { formatDate } from "@/utils";

const ACTION_LABEL = {
  draft_created: "Draft created",
  submitted: "Submitted for review",
  approved: "Approved",
  changes_required: "Changes required",
  published: "Published",
  legacy_migration: "Migrated from the previous menu",
};

function Section({ title, children }) {
  return (
    <section className="rounded-lg border border-border bg-surface p-4">
      <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-fg">{title}</h2>
      {children}
    </section>
  );
}

function Comparison({ submitted, published }) {
  if (!published) return <p className="text-sm text-muted-fg">No earlier public version.</p>;
  const { added, removed, changed } = compareMenus(submitted, published.content);
  if (added.length + removed.length + changed.length === 0) return <p className="text-sm text-muted-fg">No differences.</p>;
  return (
    <ul className="space-y-1 text-sm">
      {added.map((i) => <li key={`a${i.id}`} className="flex justify-between gap-3"><span><span className="text-success">Added</span> · <span data-no-translate>{i.name}</span></span><span className="tabular-nums">{formatCents(i.price_cents)}</span></li>)}
      {removed.map((i) => <li key={`r${i.id}`} className="flex justify-between gap-3"><span><span className="text-destructive">Removed</span> · <span data-no-translate>{i.name}</span></span><span className="tabular-nums">{formatCents(i.price_cents)}</span></li>)}
      {changed.map(({ item, old }) => <li key={`c${item.id}`} className="flex justify-between gap-3"><span><span className="text-orange-700">Changed</span> · <span data-no-translate>{item.name}</span></span><span className="tabular-nums">{formatCents(old.price_cents)} → {formatCents(item.price_cents)}</span></li>)}
    </ul>
  );
}

export default function MenuReviewDetailPage() {
  const { id } = useParams();
  const queueHref = getAdminBasePath(usePathname()) + "/menu-reviews";
  const { data, isLoading, error } = useMenuReviewDetail(id);
  const approve = useApproveMenuReview(id);
  const requestChanges = useRequestMenuChanges(id);

  const [feedback, setFeedback] = useState("");
  const [actionError, setActionError] = useState("");
  const [outcome, setOutcome] = useState("");

  if (isLoading) return <div className="flex items-center justify-center p-16"><Loader2 className="animate-spin text-muted-fg" size={24} /></div>;
  if (error || !data) return <div className="p-6 text-sm text-destructive">Could not load this menu review.</div>;

  const { revision, location, published, events, photo_count: photoCount } = data;
  const inReview = revision.status === "IN_REVIEW";
  const busy = approve.isPending || requestChanges.isPending;

  async function handleApprove() {
    setActionError("");
    setOutcome("");
    try {
      const result = await approve.mutateAsync(revision.content_hash);
      setOutcome(result.status === "PUBLISHED" ? "Approved and published" : "Approved — visible only once the business is LIVE");
    } catch (err) {
      setActionError(err?.message ?? "Could not approve this menu.");
    }
  }

  async function handleRequestChanges() {
    setActionError("");
    setOutcome("");
    if (!feedback.trim()) {
      setActionError("Enter a specific reason when requesting changes...");
      return;
    }
    try {
      await requestChanges.mutateAsync({ feedback: feedback.trim(), expectedHash: revision.content_hash });
      setFeedback("");
    } catch (err) {
      setActionError(err?.message ?? "Could not send this request.");
    }
  }

  return (
    <>
      <PageHeader
        title="Menu reviews"
        description={location.name}
        actions={<Button variant="outline" size="sm" render={<Link href={queueHref} />} nativeButton={false} className="cursor-pointer gap-1.5"><ArrowLeft size={14} /> Back to menu reviews</Button>}
      />

      <div className="grid max-w-5xl gap-5 p-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-charcoal" data-no-translate>{location.name}</h2>
              <p className="text-xs text-muted-fg" data-no-translate>{[location.city, location.category].filter(Boolean).join(" · ")}</p>
            </div>
            <MenuStatusBadge status={revision.status} />
          </div>

          <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-surface p-4 text-sm">
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-fg">Submitted on</p>
              <p className="font-medium text-charcoal tabular-nums">{formatDate(revision.submitted_at)}</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-fg">Version</p>
              <p className="font-medium text-charcoal">{`v${revision.revision_number} · ${revision.counts.items} items`}</p>
            </div>
          </div>

          <Section title="Structured menu (submitted version)"><MenuContent content={revision.content} /></Section>
          <Section title="Compare with last approved version"><Comparison submitted={revision.content} published={published} /></Section>
          {published && <Section title="Public version"><MenuContent content={published.content} /></Section>}
        </div>

        <div className="space-y-4">
          <Section title="Business status">
            <p className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${location.business_live ? "border-success/20 bg-success/10 text-success" : "border-orange-200 bg-orange-50 text-orange-700"}`} data-testid="business-status">
              {location.business_live ? "LIVE" : "Not LIVE yet"}
            </p>
          </Section>

          <Section title="What remains public?">
            <ul className="space-y-1.5 text-sm text-charcoal">
              <li className="flex justify-between gap-2"><span>Photo menu</span><span className="text-muted-fg">{location.business_live && photoCount > 0 ? "Public" : "Not public"}</span></li>
              <li className="flex justify-between gap-2"><span>{`Structured menu v${revision.revision_number}`}</span><span className="text-muted-fg">{revision.status === "PUBLISHED" && !revision.superseded_at ? "Public" : "Not public"}</span></li>
            </ul>
          </Section>

          {outcome && <p role="status" className="flex items-start gap-2 rounded-lg border border-success/30 bg-success/10 p-3 text-sm font-medium text-success" data-testid="review-outcome"><CheckCircle2 size={16} className="mt-0.5 shrink-0" /> {outcome}</p>}
          {actionError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{actionError}</p>}

          {inReview && (
            <Section title="Feedback for the business">
              <Textarea value={feedback} onChange={(e) => setFeedback(e.target.value)} rows={4} placeholder="Enter a specific reason when requesting changes..." data-testid="review-feedback" />
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button onClick={handleApprove} disabled={busy} className="cursor-pointer" data-testid="review-approve">{approve.isPending && <Loader2 size={14} className="animate-spin" />} Approve</Button>
                <Button variant="outline" onClick={handleRequestChanges} disabled={busy} className="cursor-pointer" data-testid="review-request-changes">{requestChanges.isPending && <Loader2 size={14} className="animate-spin" />} Request changes</Button>
              </div>
            </Section>
          )}

          {inReview && !location.business_live && (
            <div className="rounded-lg border border-border bg-surface-muted p-3 text-xs text-muted-fg" data-testid="approval-note">
              <p className="font-semibold text-charcoal">Approval is not publication</p>
              <p className="mt-1">This business is not LIVE yet: approval stores the reviewed revision privately. It becomes publicly eligible only when the business is LIVE. Previously published content stays visible throughout later reviews.</p>
            </div>
          )}

          {revision.feedback && (
            <div className="rounded-lg border border-orange-200 bg-orange-50 p-3 text-sm text-orange-800" data-testid="review-feedback-on-file">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide"><MessageSquareWarning size={14} /> Feedback</p>
              <p className="mt-1 whitespace-pre-wrap" data-no-translate>{revision.feedback}</p>
              <p className="mt-2 text-xs">A new revision requires another Admin review. Any previously approved public version remains unchanged.</p>
            </div>
          )}

          <Section title="Status history">
            <ol className="space-y-2 text-xs">
              {events.map((e) => (
                <li key={e.id}>
                  <p className="font-medium text-charcoal">{ACTION_LABEL[e.action] ?? e.action}</p>
                  <p className="text-muted-fg tabular-nums">{formatDate(e.created_at)}</p>
                </li>
              ))}
            </ol>
          </Section>
        </div>
      </div>
    </>
  );
}
