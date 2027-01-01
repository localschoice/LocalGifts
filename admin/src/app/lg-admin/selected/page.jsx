"use client";

/**
 * Selected · Haarlem 30 (client package, 28 Dec 2026): one personal invitation link per prospect business
 * (business.localgifts.nl/selected/{token}, no account needed) and the replies that come back. A reply is a request to talk:
 * it never creates an account, listing, order, payment or subscription. Each business also has an internal offer level; the personal
 * offer stays hidden until staff record the conversation and show it (SelectedOfferDialog).
 */
import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { BadgeEuro, Ban, Eye, FileText, Link2, Mail, PhoneCall, RefreshCw, Trash2, Users, Building2 } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import { VisitLine } from "@/components/admin/selected/VisitLine";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { IssueLinkDialog, RevokeLinkDialog, openPreview } from "@/components/admin/selected/SelectedLinkDialogs";
import { SelectedReplies } from "@/components/admin/selected/SelectedReplies";
import { OfferDialog, offerStatus, euro } from "@/components/admin/selected/SelectedOfferDialog";
import { ContactDialog } from "@/components/admin/selected/SelectedContactDialog";
import { TeamDialog } from "@/components/admin/selected/SelectedTeamDialog";
import { useDeleteSelectedTestData, useSelectedInvitations, useSelectedReplies } from "@/hooks/useSelectedHaarlem";

const STATE = {
  none: { label: "No link", style: "border-border bg-muted text-muted-fg" },
  active: { label: "Active", style: "border-success/30 bg-success/10 text-success" },
  expired: { label: "Expired", style: "border-amber-300 bg-amber-50 text-amber-800" },
  outdated: { label: "Text changed", style: "border-amber-300 bg-amber-50 text-amber-800" },
};
const OFFER_STYLE = {
  hidden: "border-border bg-muted text-muted-fg",
  talked: "border-amber-300 bg-amber-50 text-amber-800",
  visible: "border-success/30 bg-success/10 text-success",
  interest: "border-primary/30 bg-primary/10 text-primary",
};
const fmtDate = (iso) => new Date(iso).toLocaleDateString("nl-NL", { day: "numeric", month: "short" });

export default function SelectedPage() {
  return (
    <Suspense fallback={null}>
      <SelectedScreen />
    </Suspense>
  );
}

function SelectedScreen() {
  const params = useSearchParams();
  const highlight = params.get("reply");
  const list = useSelectedInvitations();
  const replies = useSelectedReplies();
  const [tab, setTab] = useState(highlight ? "replies" : "businesses");
  const [issueRow, setIssueRow] = useState(null);
  const [revokeRow, setRevokeRow] = useState(null);
  const [offerSlug, setOfferSlug] = useState(null);
  const [cleanup, setCleanup] = useState(false);
  const [contactSlug, setContactSlug] = useState(null);
  const [teamOpen, setTeamOpen] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const del = useDeleteSelectedTestData();

  const rows = list.data?.invitations ?? [];
  const newReplies = rows.reduce((n, r) => n + r.replies.new, 0);
  const preview = async (slug, opts) => setPreviewError(!(await openPreview(slug, opts)));
  const offerRow = rows.find((r) => r.slug === offerSlug && r.offer);
  const contactRow = rows.find((r) => r.slug === contactSlug);
  const manager = list.data?.me?.manager !== false;
  const replyCount = (replies.data?.replies?.length ?? 0) + (replies.data?.contacts?.length ?? 0);

  return (
    <>
      <PageHeader title="Haarlem 30 invitations" description="Personal invitation links for the 30 selected Haarlem businesses, and their replies." />

      <div className="space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-2" role="tablist">
          <Button variant={tab === "businesses" ? "default" : "outline"} size="sm" onClick={() => setTab("businesses")} role="tab" aria-selected={tab === "businesses"} data-testid="selected-tab-businesses">
            Businesses
          </Button>
          <Button variant={tab === "replies" ? "default" : "outline"} size="sm" onClick={() => setTab("replies")} role="tab" aria-selected={tab === "replies"} data-testid="selected-tab-replies">
            Replies{newReplies ? ` (${newReplies} new)` : replyCount ? ` (${replyCount})` : ""}
          </Button>
          <Button asChild variant="outline" size="sm" className="ml-auto" data-testid="selected-mail-open">
            <Link href="/lg-admin/selected/mail"><Mail className="size-4" aria-hidden="true" /> Invitation emails</Link>
          </Button>
          <Button asChild variant="outline" size="sm" data-testid="selected-page-texts-open">
            <Link href="/lg-admin/selected/page-texts"><FileText className="size-4" aria-hidden="true" /> Page texts</Link>
          </Button>
          {manager && (
            <Button asChild variant="outline" size="sm" data-testid="selected-businesses-open">
              <Link href="/lg-admin/selected/businesses"><Building2 className="size-4" aria-hidden="true" /> Businesses</Link>
            </Button>
          )}
          {manager && (
            <>
              <Button variant="outline" size="sm" onClick={() => setTeamOpen(true)} data-testid="selected-team-open">
                <Users className="size-4" aria-hidden="true" /> Staff access
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setCleanup(true)} data-testid="selected-delete-test">
                <Trash2 className="size-4" aria-hidden="true" /> Delete test data
              </Button>
            </>
          )}
        </div>

        <p className="text-sm text-muted-fg">
          A reply is a request to talk. It never creates an account, listing, order, payment or subscription. The Partnerteam gets an email
          at info@localgifts.nl for every new reply; replies through a test link go to a test mailbox instead. Personal offers stay hidden until you record the conversation and show them.
          Contact details are deleted automatically 90 days after the last contact with a business.
        </p>
        {!manager && <p className="text-sm text-charcoal" data-testid="selected-assigned-note"><span>You see only the businesses assigned to you</span>: {rows.length}</p>}
        {previewError && <p role="alert" className="text-sm text-red-600">The preview could not be opened. Allow pop-ups for this site and try again.</p>}

        {tab === "businesses" && (
          <>
            {list.isLoading && <p className="text-sm text-muted-fg">Loading…</p>}
            {list.isError && <p role="alert" className="text-sm text-red-600">The invitations could not be loaded.</p>}
            {rows.length > 0 && (
              <div className="overflow-x-auto rounded-lg border border-border bg-surface">
                <table className="w-full min-w-[900px] text-sm" data-testid="selected-table">
                  <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-fg">
                    <tr>
                      <th className="px-3 py-2">#</th>
                      <th className="px-3 py-2">Business</th>
                      <th className="px-3 py-2">Campaign / ideas</th>
                      <th className="px-3 py-2">Link</th>
                      <th className="px-3 py-2">Platform offer</th>
                      <th className="px-3 py-2">Replies</th>
                      <th className="px-3 py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const state = r.link?.state ?? "none";
                      return (
                        <tr key={r.slug} className="border-b border-border last:border-0" data-testid={`selected-row-${r.slug}`}>
                          <td className="px-3 py-2 text-muted-fg">{r.candidate_id}</td>
                          <td className="px-3 py-2">
                            <p className="font-medium text-charcoal">{r.name}</p>
                            <p className="text-xs text-muted-fg">{r.category}{r.area ? ` · ${r.area}` : ""}</p>
                          </td>
                          <td className="px-3 py-2">
                            <p className="text-charcoal">{r.campaign}</p>
                            <p className="text-xs text-muted-fg">{r.gifts.join(" / ")}</p>
                          </td>
                          <td className="px-3 py-2">
                            <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATE[state].style}`} data-testid="selected-link-state">{STATE[state].label}</span>
                            {r.link && (
                              <p className="mt-1 text-xs text-muted-fg">
                                {r.link.is_test ? "Test · " : ""}until {fmtDate(r.link.expires_at)}
                              </p>
                            )}
                            {list.data?.mail?.[r.slug]?.last_sent_at && (
                              <p className="text-xs text-muted-fg" data-testid="selected-mail-sent"><span>Email sent</span> {fmtDate(list.data.mail[r.slug].last_sent_at)}</p>
                            )}
                            <VisitLine visits={list.data?.visits?.[r.slug]} />
                            {list.data?.follow_ups?.[r.slug]?.sent > 0 && (
                              <p className="text-xs text-muted-fg" data-testid="selected-followups-sent"><span>Follow-ups sent:</span> {list.data.follow_ups[r.slug].sent} <span>· last</span> {fmtDate(list.data.follow_ups[r.slug].last_sent_at)}</p>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            {r.offer ? (
                              <>
                                <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${OFFER_STYLE[offerStatus(r.offer).key]}`} data-testid="selected-offer-state">{offerStatus(r.offer).label}</span>
                                <p className="mt-1 text-xs text-muted-fg">{r.offer.level} · {r.offer.months} <span>mo</span> · {euro(r.offer.first_year_cents)}</p>
                              </>
                            ) : <span className="text-muted-fg">–</span>}
                          </td>
                          <td className="px-3 py-2 text-charcoal">
                            {r.replies.total ? `${r.replies.total}${r.replies.new ? ` (${r.replies.new} new)` : ""}` : "–"}
                            {r.contacts > 0 && <p className="text-xs text-muted-fg">+ {r.contacts} <span>recorded</span></p>}
                            {r.erase_after && <p className="text-xs text-muted-fg" data-testid="selected-erase-after"><span>Details until</span> {fmtDate(r.erase_after)}</p>}
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex justify-end gap-1.5">
                              <Button size="sm" variant="outline" onClick={() => preview(r.slug)} data-testid="selected-preview">
                                <Eye className="size-4" aria-hidden="true" /> Preview
                              </Button>
                              {r.offer && (
                                <Button size="sm" variant="outline" onClick={() => setOfferSlug(r.slug)} data-testid="selected-offer">
                                  <BadgeEuro className="size-4" aria-hidden="true" /> Platform offer
                                </Button>
                              )}
                              <Button asChild size="sm" variant="outline" data-testid="selected-mail">
                                <Link href={`/lg-admin/selected/mail?zaak=${encodeURIComponent(r.slug)}`} aria-label={`Invitation email for ${r.name}`}><Mail className="size-4" aria-hidden="true" /></Link>
                              </Button>
                              <Button size="sm" variant="outline" onClick={() => setContactSlug(r.slug)} aria-label={`Record a reply for ${r.name}`} data-testid="selected-record">
                                <PhoneCall className="size-4" aria-hidden="true" />
                              </Button>
                              <Button size="sm" variant={r.link ? "outline" : "default"} onClick={() => setIssueRow(r)} data-testid="selected-issue">
                                {r.link ? <RefreshCw className="size-4" aria-hidden="true" /> : <Link2 className="size-4" aria-hidden="true" />}
                                {r.link ? "Replace" : "Create link"}
                              </Button>
                              {r.link && (
                                <Button size="sm" variant="ghost" onClick={() => setRevokeRow(r)} aria-label={`Revoke link for ${r.name}`} data-testid="selected-revoke">
                                  <Ban className="size-4" aria-hidden="true" />
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {tab === "replies" && (
          <>
            {replies.isLoading && <p className="text-sm text-muted-fg">Loading…</p>}
            {replies.isError && <p role="alert" className="text-sm text-red-600">The replies could not be loaded.</p>}
            {replies.data && <SelectedReplies replies={replies.data.replies} contacts={replies.data.contacts ?? []} highlightId={highlight} />}
          </>
        )}
      </div>

      {issueRow && <IssueLinkDialog key={issueRow.slug} row={issueRow} defaultDays={list.data?.default_days} maxDays={list.data?.max_days} onClose={() => setIssueRow(null)} />}
      {revokeRow && <RevokeLinkDialog row={revokeRow} onClose={() => setRevokeRow(null)} />}
      {contactRow && <ContactDialog key={contactRow.slug} row={contactRow} onClose={() => setContactSlug(null)} />}
      {teamOpen && <TeamDialog businesses={rows} onClose={() => setTeamOpen(false)} />}
      {offerRow && <OfferDialog key={offerRow.slug} row={offerRow} onClose={() => setOfferSlug(null)} onPreview={preview} />}

      <Dialog open={cleanup} onOpenChange={setCleanup}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete all test data?</DialogTitle>
            <DialogDescription>Removes every test link, the replies and notices sent through them, and replies recorded as test. Real links and replies stay.</DialogDescription>
          </DialogHeader>
          {del.isError && <p role="alert" className="text-sm text-red-600">Could not delete the test data.</p>}
          {del.isSuccess && <p role="status" className="text-sm text-charcoal" data-testid="selected-deleted">Deleted {del.data.deleted_links} test link(s) and {del.data.deleted_contacts ?? 0} test record(s).</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => { setCleanup(false); del.reset(); }}>Close</Button>
            <Button variant="destructive" onClick={() => del.mutate()} disabled={del.isPending} data-testid="selected-delete-confirm">
              {del.isPending ? "Deleting…" : "Delete test data"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
