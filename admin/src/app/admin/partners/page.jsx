"use client";

import { useState, useMemo } from "react";
import { Plus, Copy, Check, ExternalLink, Search } from "lucide-react";
import { usePartners, useCreatePartner, useTogglePartner } from "@/hooks/usePartners";
import PageHeader from "@/components/admin/PageHeader";
import CreatePartnerForm from "@/components/forms/CreatePartnerForm";
import PartnerDetailModal from "@/components/admin/PartnerDetailModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDate } from "@/utils";
import { ONBOARDING_STATUS_STYLE, ONBOARDING_STATUS_LABEL } from "@/lib/onboardingStatus";

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <button
      onClick={copy}
      className="cursor-pointer text-muted-fg hover:text-charcoal transition-colors"
      title="Copy referral code"
    >
      {copied ? <Check size={13} className="text-success" /> : <Copy size={13} />}
    </button>
  );
}

// Direct user report (2026-10-05) — classic /admin now defaults to
// LC-only with no toggle/product column, same reasoning as payouts/
// page.jsx's own comment — /lg-admin's wrapper still overrides this with
// `lockProduct="lg"`.
export default function PartnersPage({ lockProduct = "lc" } = {}) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [createError, setCreateError] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  // TASK 36 — "" means all statuses; the real review queue is `in_review`.
  const [onboardingFilter, setOnboardingFilter] = useState("");
  // Direct user request — this table mixes Locals Choice's own invited
  // partners with Localgifts' self-registered businesses, with no way to
  // tell them apart at a glance or filter between them. `submitted_at` is
  // the real, permanent signal for which is which: it's ONLY ever set by
  // `submitForReview` (the LG self-registration flow, business.onboarding.
  // service.js) — an LC-invited partner (admin.partners.service.js:
  // createPartner) never has it set, regardless of their current
  // onboarding_status (which becomes indistinguishable — both read 'live'
  // — once an LG business finishes onboarding, so `onboarding_status`
  // alone can't be this filter). Client-side, not a new backend param —
  // this list is already fetched unpaginated in full, and the whole
  // partners table is well under the size where that matters.
  const [productFilter, setProductFilter] = useState(lockProduct ?? ""); // "" | "lg" | "lc"
  const [search, setSearch] = useState("");

  const { data: partners, isLoading } = usePartners(
    onboardingFilter ? { onboarding_status: onboardingFilter } : {}
  );
  const createPartner = useCreatePartner();
  const togglePartner = useTogglePartner();

  const visiblePartners = useMemo(() => {
    if (!partners) return partners;
    const q = search.trim().toLowerCase();
    return partners.filter((p) => {
      const isLg = !!p.submitted_at;
      if (productFilter === "lg" && !isLg) return false;
      if (productFilter === "lc" && isLg) return false;
      if (q && !`${p.name} ${p.email} ${p.referral_code}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [partners, productFilter, search]);
  const hasActiveFilter = !!(onboardingFilter || productFilter || search);

  const handleCreate = async (values) => {
    setCreateError("");
    try {
      await createPartner.mutateAsync(values);
      setDialogOpen(false);
    } catch (err) {
      setCreateError(err.data?.error ?? err.message ?? "Failed to create partner.");
    }
  };

  const handleToggle = (id) => {
    togglePartner.mutate(id);
  };

  return (
    <>
      <PageHeader
        title="Partners"
        description="Manage partner accounts and their referral links."
        actions={
          <Button
            size="sm"
            className="cursor-pointer bg-gold text-black hover:bg-gold-hover"
            onClick={() => { setCreateError(""); setDialogOpen(true); }}
          >
            <Plus size={15} />
            Add partner
          </Button>
        }
      />

      {/* Direct user bug fix — search + both filters used to live crammed
          into the header's own single inline actions row alongside the
          title/description, which had nowhere near enough width for all of
          it (three controls + a button) — the title column got squeezed
          into a narrow, word-wrapped mess instead. A dedicated toolbar row
          below the header, full page width, wraps cleanly instead. */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface px-6 py-3">
        <div className="relative">
          <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-fg" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, code…"
            className="w-56 pl-8"
          />
        </div>
        {!lockProduct && (
          <Select value={productFilter || "all"} onValueChange={(v) => setProductFilter(v === "all" ? "" : v)}>
            <SelectTrigger className="w-40 cursor-pointer">
              <SelectValue placeholder="All products" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All products</SelectItem>
              <SelectItem value="lg">Localgifts</SelectItem>
              <SelectItem value="lc">Locals Choice</SelectItem>
            </SelectContent>
          </Select>
        )}
        <Select value={onboardingFilter || "all"} onValueChange={(v) => setOnboardingFilter(v === "all" ? "" : v)}>
          <SelectTrigger className="w-48 cursor-pointer">
            <SelectValue placeholder="All onboarding statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All onboarding statuses</SelectItem>
            <SelectItem value="in_review">In review</SelectItem>
            <SelectItem value="draft">Draft</SelectItem>
            <SelectItem value="changes_required">Changes required</SelectItem>
            <SelectItem value="approved_awaiting_payment">Awaiting payment</SelectItem>
            <SelectItem value="rejected">Rejected</SelectItem>
            <SelectItem value="live">Live</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="p-6">
        <div className="rounded-lg border border-border bg-surface">
          {/* Table header */}
          <div className={`grid items-center gap-4 border-b border-border px-5 py-3 text-xs font-medium uppercase tracking-wider text-muted-fg ${lockProduct ? "grid-cols-[1fr_auto_auto_auto_auto]" : "grid-cols-[1fr_auto_auto_auto_auto_auto]"}`}>
            <span>Partner</span>
            {!lockProduct && <span>Product</span>}
            <span className="hidden sm:block">Referral code</span>
            <span className="hidden sm:block">Since</span>
            <span>Onboarding</span>
            <span>Active</span>
          </div>

          {/* Rows */}
          <div className="divide-y divide-border">
            {isLoading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className={`grid items-center gap-4 px-5 py-4 ${lockProduct ? "grid-cols-[1fr_auto_auto_auto_auto]" : "grid-cols-[1fr_auto_auto_auto_auto_auto]"}`}>
                  <div className="space-y-1.5">
                    <div className="h-3.5 w-32 animate-pulse rounded bg-surface-muted" />
                    <div className="h-3 w-24 animate-pulse rounded bg-surface-muted" />
                  </div>
                  {!lockProduct && <div className="h-5 w-16 animate-pulse rounded-full bg-surface-muted" />}
                  <div className="hidden h-3.5 w-24 animate-pulse rounded bg-surface-muted sm:block" />
                  <div className="hidden h-3.5 w-20 animate-pulse rounded bg-surface-muted sm:block" />
                  <div className="h-5 w-20 animate-pulse rounded-full bg-surface-muted" />
                  <div className="h-5 w-9 animate-pulse rounded-full bg-surface-muted" />
                </div>
              ))
            ) : !visiblePartners?.length ? (
              <p className="px-5 py-10 text-center text-sm text-muted-fg">No partners{hasActiveFilter ? " match this filter" : " yet. Add one to get started"}.</p>
            ) : (
              visiblePartners.map((partner) => {
                const isLg = !!partner.submitted_at;
                return (
                <div
                  key={partner.id}
                  className={`grid items-center gap-4 px-5 py-4 ${lockProduct ? "grid-cols-[1fr_auto_auto_auto_auto]" : "grid-cols-[1fr_auto_auto_auto_auto_auto]"}`}
                >
                  {/* Name + email — clickable for detail */}
                  <button
                    onClick={() => { setSelectedId(partner.id); setModalOpen(true); }}
                    className="min-w-0 text-left cursor-pointer"
                  >
                    <p className="truncate text-sm font-medium text-charcoal hover:text-gold transition-colors">{partner.name}</p>
                    <p className="truncate text-xs text-muted-fg">{partner.email}</p>
                  </button>

                  {/* Product source — real signal is submitted_at (only ever
                      set by LG's own self-registration submitForReview),
                      not onboarding_status (both products can show 'live').
                      Omitted entirely in the LG-only portal — every row is
                      already LocalGifts, the badge would be pure noise. */}
                  {!lockProduct && (
                    <span className={`w-fit inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${
                      isLg ? "bg-violet-50 text-violet-700 border-violet-200" : "bg-blue-50 text-blue-700 border-blue-200"
                    }`}>
                      {isLg ? "Localgifts" : "Locals Choice"}
                    </span>
                  )}

                  {/* Referral code */}
                  <div className="hidden items-center gap-1.5 sm:flex">
                    <span className="font-mono text-xs text-charcoal">{partner.referral_code}</span>
                    <CopyButton text={partner.referral_code} />
                    <a
                      href={partner.referral_link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-muted-fg hover:text-gold transition-colors"
                      title="Open referral link"
                    >
                      <ExternalLink size={13} />
                    </a>
                  </div>

                  {/* Date */}
                  <span className="hidden text-xs text-muted-fg sm:block">
                    {formatDate(partner.created_at)}
                  </span>

                  {/* Onboarding status badge (TASK 36) */}
                  <span className={`w-fit inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${
                    ONBOARDING_STATUS_STYLE[partner.onboarding_status] ?? "bg-muted text-muted-fg border-border"
                  }`}>
                    {ONBOARDING_STATUS_LABEL[partner.onboarding_status] ?? partner.onboarding_status ?? "—"}
                  </span>

                  {/* Toggle */}
                  <Switch
                    checked={partner.active}
                    onCheckedChange={() => handleToggle(partner.id)}
                    disabled={togglePartner.isPending && togglePartner.variables === partner.id}
                    size="sm"
                    className="cursor-pointer"
                  />
                </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Partner detail modal */}
      <PartnerDetailModal
        partnerId={selectedId}
        open={modalOpen}
        onOpenChange={setModalOpen}
      />

      {/* Create partner dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add partner</DialogTitle>
          </DialogHeader>
          <CreatePartnerForm
            onSubmit={handleCreate}
            isSubmitting={createPartner.isPending}
            error={createError}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
