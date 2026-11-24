"use client";

/**
 * Wrapped V2 - Together review. The business answers "Can the giver enjoy it together?" (Yes / No / Not sure). Only a LocalGifts Admin can verify a
 * "Yes"; "No" and "Not sure" stay unavailable. This list is the Admin overview of Gifts marked "Not sure" plus the "Yes" answers waiting for verification.
 */
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Loader2, ShieldCheck, ExternalLink, Users } from "lucide-react";
import { useTogetherReview, useSetTogetherVerified } from "@/hooks/useTogetherReview";
import { getAdminBasePath } from "@/lib/adminPortal";
import { Button } from "@/components/ui/button";
import TogetherVerifyDialog from "@/components/admin/TogetherVerifyDialog";

const FILTERS = [
  { key: "not_sure", label: "Not sure" },
  { key: "pending", label: "Waiting for verification" },
  { key: "verified", label: "Verified" },
  { key: "all", label: "All" },
];

const ANSWER_LABEL = { yes: "Yes", no: "No", unknown: "Not sure" };

export default function TogetherReviewPage() {
  const giveBase = getAdminBasePath(usePathname()) + "/give";
  const [filter, setFilter] = useState("not_sure");
  const { data, isLoading, isError } = useTogetherReview(filter);
  const setVerified = useSetTogetherVerified();
  const [dialog, setDialog] = useState(null); // { gift, action }
  const [dialogError, setDialogError] = useState("");
  const gifts = data?.gifts ?? [];

  async function confirm() {
    setDialogError("");
    try {
      await setVerified.mutateAsync({ giftId: dialog.gift.id, verified: dialog.action === "verify" });
      setDialog(null);
    } catch (err) {
      setDialogError(err.data?.message ?? err.message ?? "Could not update the verification.");
    }
  }

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-muted-fg">
        Businesses answer &quot;Can the giver enjoy it together?&quot;. Together is only offered to buyers for a Gift marked &quot;Yes&quot; that you verified.
        &quot;No&quot; and &quot;Not sure&quot; stay unavailable.
      </p>

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Together review filter">
        {FILTERS.map((f) => (
          <button key={f.key} type="button" role="tab" aria-selected={filter === f.key} onClick={() => setFilter(f.key)} data-testid={`together-filter-${f.key}`}
            className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium ${filter === f.key ? "border-gold bg-gold/10 text-charcoal" : "border-border text-muted-fg hover:text-charcoal"}`}>
            {f.label}
          </button>
        ))}
      </div>

      <div className="divide-y divide-border rounded-lg border border-border bg-surface" data-testid="together-review-list">
        {isLoading ? (
          <div className="flex justify-center py-12"><Loader2 size={18} className="animate-spin text-muted-fg" /></div>
        ) : isError ? (
          <p className="px-5 py-10 text-center text-sm text-destructive">Could not load the Together review.</p>
        ) : gifts.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-5 py-14 text-center text-sm text-muted-fg">
            <Users size={30} className="opacity-30" />
            <p>No Gifts in this view.</p>
          </div>
        ) : gifts.map((g) => (
          <div key={g.id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start sm:justify-between" data-testid="together-review-row">
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-medium text-charcoal">{g.title_en || g.title_nl}</p>
              {g.title_en && g.title_nl && g.title_nl !== g.title_en && <p className="text-xs text-muted-fg">{g.title_nl}</p>}
              <p className="text-xs text-muted-fg">{g.business ?? "-"}{g.city ? ` - ${g.city}` : ""} - {g.type === "value" ? "Choice" : "Surprise"} - {g.status}</p>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="rounded-full border border-border px-2 py-0.5 text-xs font-medium text-charcoal">Business answer: {ANSWER_LABEL[g.together_eligible] ?? g.together_eligible}</span>
                {g.together_eligible === "yes" && (
                  g.verified
                    ? <span className="inline-flex items-center gap-1 rounded-full border border-success/20 bg-success/10 px-2 py-0.5 text-xs font-medium text-success"><ShieldCheck size={12} />Verified</span>
                    : <span className="rounded-full border border-gold/30 bg-gold/10 px-2 py-0.5 text-xs font-medium text-charcoal">Waiting for verification</span>
                )}
              </div>
              {g.together_eligible === "yes" && (g.together_terms_en || g.together_terms_nl) && (
                <p className="pt-0.5 text-xs text-muted-fg">Business terms: {[g.together_terms_en && `EN: ${g.together_terms_en}`, g.together_terms_nl && `NL: ${g.together_terms_nl}`].filter(Boolean).join(" / ")}</p>
              )}
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Button asChild variant="outline" size="sm" className="cursor-pointer">
                <Link href={`${giveBase}/gifts/${g.id}`}><ExternalLink size={13} />Open Gift</Link>
              </Button>
              {g.together_eligible === "yes" && (
                <Button size="sm" variant={g.verified ? "outline" : "default"} className="cursor-pointer" data-testid={g.verified ? "together-unverify" : "together-verify"}
                  onClick={() => { setDialogError(""); setDialog({ gift: g, action: g.verified ? "unverify" : "verify" }); }}>
                  {g.verified ? "Remove verification" : "Verify"}
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>

      <TogetherVerifyDialog action={dialog?.action} giftTitle={dialog ? dialog.gift.title_en || dialog.gift.title_nl : ""} pending={setVerified.isPending} error={dialogError}
        onCancel={() => setDialog(null)} onConfirm={confirm} />
    </div>
  );
}
