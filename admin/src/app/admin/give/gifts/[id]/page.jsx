"use client";

/**
 * Gift Detail + Give Settings (spec §5; mock: LG_Give_Admin_FINAL.pdf
 * page 2) — Give Admin (track 02) TASK 3's real deliverable, replacing
 * TASK 1's placeholder at this same route.
 *
 * Real scope point (this task's own brief, worth restating here): this
 * view edits the Gift's BASE fields (status, price, validity, quantity)
 * too, not only the new Give taxonomy layer — spec §5's own "Correct the
 * source data; never add a bypassing Show in Give control." Base-field
 * edits and status transitions go through the backend's reuse of
 * `business.lg.service.js:updateGift`/`setGiftStatus` (see
 * adminGive.gift.service.js's own header) — this page just calls the
 * admin endpoints wrapping them, same real validation either way.
 */
import GiftClassificationPanel from "@/components/admin/GiftClassificationPanel";
import SelectAllToggle from "@/components/admin/SelectAllToggle";
import { formatDate } from "@/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import {
  ArrowLeft, Loader2, CheckCircle2, XCircle, AlertTriangle, Play, Pause,
} from "lucide-react";
import {
  useGiveGift, useUpdateGiveGiftBaseFields, useSetGiveGiftStatus,
  useSetGiveGiftOccasions,
} from "@/hooks/useGiveGift";
import { getAdminBasePath } from "@/lib/adminPortal";
import PageHeader from "@/components/admin/PageHeader";
import AvailabilityPanel from "@/components/admin/AvailabilityPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import TogetherVerifyDialog from "@/components/admin/TogetherVerifyDialog";
import { useSetTogetherVerified } from "@/hooks/useTogetherReview";

const STATUS_STYLE = {
  draft: "bg-muted text-muted-fg border-border",
  published: "bg-success/10 text-success border-success/20",
  paused: "bg-gold/10 text-gold border-gold/30",
};

// Every code eligibilityReasons() can return (constants/give.js:GIVE_ELIGIBILITY_REASON)
// — route:'place' means OUTSIDE_RADIUS/WRONG_BUSINESS structurally can't
// fire for THIS view's own query shape (see adminGive.gift.service.js),
// still mapped defensively rather than assumed unreachable forever.
const REASON_LABEL = {
  BUSINESS_NOT_LIVE: "Business is not LIVE",
  GIFT_NOT_LIVE: "Gift is not published",
  OUTSIDE_VALIDITY: "Outside its validity window",
  NOT_SELLABLE: "Not sellable (paused, or sold out)",
  INVALID_PRICE: "Price is zero or invalid",
  INVALID_LOCATION: "Business location has no valid coordinates",
  MATCHING_INCOMPLETE: "No Give category assigned",
  INACTIVE_CATEGORY: "Assigned category is inactive (or missing)",
  OUTSIDE_RADIUS: "Outside the customer's search radius",
  WRONG_BUSINESS: "Not the selected business",
};

const LEGACY_CATEGORIES = ["groceries", "eat_drink", "experiences", "services"];

const euros = (cents) => (cents != null ? (cents / 100).toFixed(2) : "");
const toCents = (euroStr) => (euroStr === "" || euroStr == null ? null : Math.round(Number(euroStr) * 100));

const BASE_FIELDS = ["type", "category", "title_nl", "title_en", "price_cents", "value_cents", "validity_days", "end_date", "quantity_limit"];
const TOGETHER_FIELDS = ["together_eligible", "together_terms_nl", "together_terms_en"];

function formFromGift(gift) {
  return {
    type: gift.type,
    category: gift.category ?? "",
    title_nl: gift.title_nl ?? "",
    title_en: gift.title_en ?? "",
    price_cents: gift.price_cents,
    value_cents: gift.value_cents,
    validity_days: gift.validity_days ?? "",
    end_date: gift.end_date ? gift.end_date.slice(0, 10) : "",
    quantity_limit: gift.quantity_limit ?? "",
    together_eligible: gift.together_eligible ?? "unknown",
    together_terms_nl: gift.together_terms_nl ?? "",
    together_terms_en: gift.together_terms_en ?? "",
  };
}

const changedFields = (form, saved, fields) => fields.some((k) => String(form[k] ?? "") !== String(saved[k] ?? ""));

export default function GiveGiftDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const giveBase = getAdminBasePath(usePathname()) + "/give";
  const { data: gift, isLoading, isError } = useGiveGift(id);
  const updateBaseFields = useUpdateGiveGiftBaseFields(id);
  const setTogetherVerified = useSetTogetherVerified();
  const [togetherAction, setTogetherAction] = useState(null); // 'verify' | 'unverify'
  const [togetherError, setTogetherError] = useState("");
  const setStatus = useSetGiveGiftStatus(id);
  const setOccasions = useSetGiveGiftOccasions(id);

  const availabilityRef = useRef(null);
  const [availabilityDirty, setAvailabilityDirty] = useState(false);
  const handleAvailabilityDirty = useCallback((d) => setAvailabilityDirty(d), []);
  const [form, setForm] = useState(null);
  const [formError, setFormError] = useState("");
  const [pendingStatusChange, setPendingStatusChange] = useState(false); // TASK 6 — spec §9: "Confirm... status changes"

  // Local editable copy — reset whenever a fresh server value lands (initial
  // load, or after a save round-trips the real updated row).
  useEffect(() => {
    if (gift) setForm(formFromGift(gift));
  }, [gift]);

  if (isLoading || !form) {
    return <div className="flex justify-center py-16"><Loader2 size={20} className="animate-spin text-muted-fg" /></div>;
  }
  if (isError || !gift) {
    return (
      <>
        <PageHeader title="Gift Detail" actions={<Button variant="outline" size="sm" className="cursor-pointer" onClick={() => router.push(giveBase)}><ArrowLeft size={14} />Back</Button>} />
        <div className="p-6"><p className="text-sm text-destructive">Gift not found.</p></div>
      </>
    );
  }

  const title = gift.title_en || gift.title_nl;

  // "Save changes" lives in the page header and only appears while something is unsaved
  // (client review 2023-10-26). One click saves the Gift data and the Together settings together.
  const saved = formFromGift(gift);
  const baseDirty = changedFields(form, saved, BASE_FIELDS);
  const togetherDirty = changedFields(form, saved, TOGETHER_FIELDS);
  const dirty = baseDirty || togetherDirty || availabilityDirty;

  async function handleSaveChanges() {
    setFormError("");
    // The availability change needs a written reason: if it is missing, take the admin to that field
    // instead of silently saving only part of what they changed.
    if (availabilityDirty && !availabilityRef.current?.canSave()) {
      availabilityRef.current?.focusMissing();
      return;
    }
    const payload = {};
    if (baseDirty) {
      Object.assign(payload, {
        type: form.type,
        category: form.category || null,
        title_nl: form.title_nl,
        title_en: form.title_en,
        price_cents: Number(form.price_cents) || 0,
        value_cents: form.type === "value" ? Number(form.value_cents) || 0 : null,
        validity_days: form.validity_days === "" ? null : Number(form.validity_days),
        end_date: form.end_date || null,
        quantity_limit: form.quantity_limit === "" ? null : Number(form.quantity_limit),
      });
    }
    if (togetherDirty) {
      Object.assign(payload, {
        together_eligible: form.together_eligible,
        together_terms_nl: form.together_eligible === "yes" ? form.together_terms_nl || null : null,
        together_terms_en: form.together_eligible === "yes" ? form.together_terms_en || null : null,
      });
    }
    try {
      if (baseDirty || togetherDirty) await updateBaseFields.mutateAsync(payload);
      if (availabilityDirty) await availabilityRef.current.save();
    } catch (err) {
      setFormError(err.data?.error ?? err.message ?? "Failed to save.");
    }
  }

  function handleDiscardChanges() {
    setFormError("");
    setForm(formFromGift(gift));
    availabilityRef.current?.reset();
  }

  function handleBack() {
    if (dirty && !window.confirm("You have unsaved changes. Leave without saving?")) return;
    router.push(giveBase);
  }

  // Gift Wrapped 2.0 (#52 part B): Together verification (separate from the editable Together settings, which
  // now save from the header together with the rest of the Gift data).
  async function confirmTogetherVerification() {
    setTogetherError("");
    try {
      await setTogetherVerified.mutateAsync({ giftId: id, verified: togetherAction === "verify" });
      setTogetherAction(null);
    } catch (err) {
      setTogetherError(err.data?.message ?? err.message ?? "Could not update the verification.");
    }
  }

  // TASK 6 audit finding: Publish/Pause fired the mutation immediately on
  // click, with no confirmation — spec §9 explicitly lists "status
  // changes" among the actions requiring one, alongside category remap
  // (already confirmed, TASK 3) and deactivation-with-references (fixed
  // in Taxonomy Settings, this same task). Both directions confirm now —
  // pausing a live Gift and publishing one are both real, customer-facing
  // consequences.
  function handleToggleStatus() {
    setPendingStatusChange(true);
  }

  async function commitStatusChange() {
    const target = gift.status === "published" ? "paused" : "published";
    setFormError("");
    try {
      await setStatus.mutateAsync(target);
    } catch (err) {
      setFormError(err.data?.error ?? err.message ?? "Failed to change status.");
    }
    setPendingStatusChange(false);
  }

  async function toggleOccasion(occId) {
    const current = gift.give_settings.occasions.map((o) => o.id);
    const next = current.includes(occId) ? current.filter((id) => id !== occId) : [...current, occId];
    try {
      await setOccasions.mutateAsync(next);
    } catch (err) {
      setFormError(err.data?.error ?? err.message ?? "Failed to update occasions.");
    }
  }

  async function setAllOccasions(on) {
    try {
      await setOccasions.mutateAsync(on ? gift.taxonomy_options.occasions.map((o) => o.id) : []);
    } catch (err) {
      setFormError(err.data?.error ?? err.message ?? "Failed to update occasions.");
    }
  }

  return (
    <>
      <PageHeader
        title={title}
        description={
          <span className="flex flex-col gap-0.5">
            <span className="flex flex-wrap items-center gap-1.5 text-xs">
              <Link href={giveBase} className="hover:underline">Give</Link>
              <span>›</span>
              <Link href={`${giveBase}/business/${gift.location_id}`} className="hover:underline">Business</Link>
              {/* The current Gift's name is already the page heading - repeating it in the breadcrumb only wraps badly on phones. */}
              <span className="hidden sm:inline">›</span>
              <span className="hidden text-charcoal sm:inline">{title}</span>
            </span>
            {/* TASK 6 NL/EN audit fix — the header above shows title_en (or
                title_nl as fallback) as the single heading; this is a real
                content field (spec §10), not UI chrome, so the OTHER
                locale's real value needs to stay visible/available too, not
                silently dropped. */}
            {gift.title_nl && gift.title_nl !== title && <span className="text-xs text-muted-fg">NL: {gift.title_nl}</span>}
          </span>
        }
        actions={
          <div className="flex items-center gap-2">
            {/* Always visible; only enabled while something is unsaved. */}
            <Button size="sm" className="cursor-pointer bg-gold text-black hover:bg-gold-hover" onClick={handleSaveChanges} disabled={!dirty || updateBaseFields.isPending} data-testid="save-changes">
              {updateBaseFields.isPending && <Loader2 size={13} className="animate-spin" />}
              Save changes
            </Button>
            {dirty && (
              <Button size="sm" variant="ghost" className="cursor-pointer" onClick={handleDiscardChanges} disabled={updateBaseFields.isPending} data-testid="discard-changes">
                Discard
              </Button>
            )}
            <span className={`rounded-full border px-2.5 py-1 text-xs font-medium ${STATUS_STYLE[gift.status] ?? ""}`}>{gift.status}</span>
            {(gift.status === "published" || gift.status === "paused") && (
              <Button size="sm" variant="outline" className="cursor-pointer" onClick={handleToggleStatus} disabled={setStatus.isPending}>
                {setStatus.isPending ? <Loader2 size={13} className="animate-spin" /> : gift.status === "published" ? <Pause size={13} /> : <Play size={13} />}
                {gift.status === "published" ? "Pause" : "Publish"}
              </Button>
            )}
            {gift.status === "draft" && (
              <Button size="sm" className="cursor-pointer bg-gold text-black hover:bg-gold-hover" onClick={handleToggleStatus} disabled={setStatus.isPending}>
                {setStatus.isPending && <Loader2 size={13} className="animate-spin" />}
                <Play size={13} /> Publish
              </Button>
            )}
            <Button variant="outline" size="sm" className="cursor-pointer" onClick={handleBack}>
              <ArrowLeft size={14} /><span className="hidden sm:inline">Back</span>
            </Button>
          </div>
        }
      />

      {formError && <p className="px-6 pt-4 text-sm text-destructive">{formError}</p>}

      <div className="grid gap-6 p-6 lg:grid-cols-2">
        <div className="lg:col-span-2"><AvailabilityPanel target="gift" id={id} controlRef={availabilityRef} onDirtyChange={handleAvailabilityDirty} /></div>
        {/* ── Base fields ────────────────────────────────────────────── */}
        <div className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-charcoal">Gift data</h2>
          <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Type</Label>
                <Select value={form.type} onValueChange={(v) => setForm({ ...form, type: v })}>
                  <SelectTrigger className="cursor-pointer"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="offer">Surprise</SelectItem><SelectItem value="value">Choice</SelectItem></SelectContent>
                </Select>
              </div>
              <div className="space-y-1"><Label>Discover category</Label>
                <Select value={form.category || undefined} onValueChange={(v) => setForm({ ...form, category: v })}>
                  <SelectTrigger className="cursor-pointer"><SelectValue placeholder="Select…" /></SelectTrigger>
                  <SelectContent>{LEGACY_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Price (€)</Label>
                <Input type="number" step="0.01" min="0" value={euros(form.price_cents)} onChange={(e) => setForm({ ...form, price_cents: toCents(e.target.value) })} />
              </div>
              {form.type === "value" && (
                <div className="space-y-1"><Label>Value (€)</Label>
                  <Input type="number" step="0.01" min="0" value={euros(form.value_cents)} onChange={(e) => setForm({ ...form, value_cents: toCents(e.target.value) })} />
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Validity (days)</Label>
                <Input type="number" min="1" value={form.validity_days} onChange={(e) => setForm({ ...form, validity_days: e.target.value })} placeholder="—" />
              </div>
              <div className="space-y-1"><Label>End date</Label>
                <Input type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Quantity limit</Label>
                <Input type="number" min="1" value={form.quantity_limit} onChange={(e) => setForm({ ...form, quantity_limit: e.target.value })} placeholder="Unlimited" />
              </div>
              <div className="space-y-1"><Label>Sold</Label>
                <p className="flex h-8 items-center px-1 text-sm text-muted-fg">{gift.quantity_sold}</p>
              </div>
            </div>
            <div className="flex items-center justify-between border-t border-border pt-3">
              <span className="flex items-center gap-1.5 text-xs text-muted-fg">
                Sellable (derived): {gift.sellable ? <CheckCircle2 size={13} className="text-success" /> : <XCircle size={13} className="text-destructive" />}
              </span>
            </div>
          </div>
        </div>

        {/* ── Give Settings ──────────────────────────────────────────── */}
        <div className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-charcoal">Classification</h2>
          <div className="rounded-lg border border-border bg-surface p-4 space-y-4">
            <GiftClassificationPanel key={id} giftId={id} />

            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <Label>Occasions</Label>
                <SelectAllToggle
                  disabled={setOccasions.isPending}
                  allSelected={gift.taxonomy_options.occasions.length > 0 && gift.taxonomy_options.occasions.every((o) => gift.give_settings.occasions.some((so) => so.id === o.id))}
                  onChange={setAllOccasions}
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {gift.taxonomy_options.occasions.map((o) => {
                  const selected = gift.give_settings.occasions.some((so) => so.id === o.id);
                  return (
                    <button key={o.id} type="button" disabled={setOccasions.isPending} onClick={() => toggleOccasion(o.id)} title={o.label_nl}
                      className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs font-medium disabled:opacity-40 ${selected ? "border-gold bg-gold/10 text-charcoal" : "border-border text-muted-fg"}`}>
                      {selected && "✓ "}{o.label_en}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Gift Wrapped 2.0 (#52 part B) - Together: only enabled when the Gift's own conditions let the giver take part. */}
            <div className="space-y-2" data-testid="together-settings">
              <Label>Together (Gift Wrapped)</Label>
              <p className="text-[11px] text-muted-fg">
                Buyers can turn on Together only when this is &quot;Yes&quot;: the Gift&apos;s conditions must let the sender and the recipient enjoy it together
                (not just &quot;for two&quot; or a high value). Unknown keeps Together disabled. The business sets this too; you can override it.
              </p>
              <div className="flex flex-wrap gap-1.5">
                {[["yes", "Yes"], ["no", "No"], ["unknown", "Not sure"]].map(([value, label]) => (
                  <button key={value} type="button" onClick={() => setForm({ ...form, together_eligible: value })} data-testid={`together-${value}`}
                    className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs font-medium ${form.together_eligible === value ? "border-gold bg-gold/10 text-charcoal" : "border-border text-muted-fg"}`}>
                    {form.together_eligible === value && "✓ "}{label}
                  </button>
                ))}
              </div>
              {form.together_eligible === "yes" && (
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label className="text-[11px]">Extra terms (EN, optional)</Label>
                    <Input value={form.together_terms_en} maxLength={500} onChange={(e) => setForm({ ...form, together_terms_en: e.target.value })} placeholder="e.g. Both of you must be present" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Extra terms (NL, optioneel)</Label>
                    <Input value={form.together_terms_nl} maxLength={500} onChange={(e) => setForm({ ...form, together_terms_nl: e.target.value })} placeholder="bijv. Jullie moeten er allebei bij zijn" />
                  </div>
                </div>
              )}

              <div className="space-y-2 rounded-md border border-border bg-surface-muted p-3" data-testid="together-verification">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-charcoal">Verification:</span>
                  {gift.together_eligible !== "yes" ? (
                    <span className="text-xs text-muted-fg">Not verifiable ({gift.together_eligible === "no" ? "business answered No" : "business is not sure"}). Together stays unavailable.</span>
                  ) : gift.together_verified ? (
                    <span className="text-xs font-medium text-success" data-testid="together-verified-state">Verified{gift.together_verified_at ? ` on ${formatDate(gift.together_verified_at)}` : ""}. Buyers can add Together.</span>
                  ) : (
                    <span className="text-xs font-medium text-charcoal" data-testid="together-verified-state">Waiting for verification. Together is unavailable to buyers until verified.</span>
                  )}
                </div>
                {gift.together_eligible === "yes" && (
                  <Button size="sm" variant={gift.together_verified ? "outline" : "default"} className="cursor-pointer" data-testid={gift.together_verified ? "together-detail-unverify" : "together-detail-verify"}
                    onClick={() => { setTogetherError(""); setTogetherAction(gift.together_verified ? "unverify" : "verify"); }}>
                    {gift.together_verified ? "Remove verification" : "Verify Together"}
                  </Button>
                )}
                <p className="text-[11px] text-muted-fg">Changing the answer or the extra terms (by the business or here) resets the verification: it has to be verified again.</p>
              </div>
            </div>

            <p className="text-[11px] text-muted-fg">Admin classifies every Gift here; businesses provide none of it. Manage the options in Gift options.</p>
          </div>

          {/* ── Eligibility panel — every applicable reason, not just the first ── */}
          <div className="rounded-lg border border-border bg-surface p-4 space-y-2">
            <div className="flex items-center gap-2">
              {gift.give_eligible ? <CheckCircle2 size={16} className="text-success" /> : <XCircle size={16} className="text-destructive" />}
              <span className="text-sm font-semibold text-charcoal">Eligible for Give: {gift.give_eligible ? "Yes" : "No"}</span>
            </div>
            {!gift.give_eligible && (
              <ul className="space-y-1.5">
                {gift.eligibility_reasons.map((reason) => (
                  <li key={reason} className="flex items-start gap-2 text-xs text-muted-fg">
                    <AlertTriangle size={12} className="mt-0.5 shrink-0 text-gold" />
                    <span>{REASON_LABEL[reason] ?? reason} <span className="font-mono text-[10px] text-muted-fg/70">({reason})</span></span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Status-change confirmation — TASK 6 (spec §9) */}
      <TogetherVerifyDialog action={togetherAction} giftTitle={title} pending={setTogetherVerified.isPending} error={togetherError}
        onCancel={() => setTogetherAction(null)} onConfirm={confirmTogetherVerification} />

      <Dialog open={pendingStatusChange} onOpenChange={(open) => { if (!open) setPendingStatusChange(false); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>{gift.status === "published" ? "Pause" : "Publish"} this Gift?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-fg">
            {gift.status === "published"
              ? "Pausing removes it from Give and Discover immediately. It can be published again later."
              : "Publishing makes it visible on Discover and, if it meets every Give eligibility check, in Give results too."}
          </p>
          <div className="flex justify-end gap-2 mt-2">
            <Button variant="outline" size="sm" onClick={() => setPendingStatusChange(false)} className="cursor-pointer">Cancel</Button>
            <Button size="sm" className="cursor-pointer bg-gold text-black hover:bg-gold-hover" onClick={commitStatusChange} disabled={setStatus.isPending}>
              {setStatus.isPending && <Loader2 size={13} className="animate-spin" />}
              {gift.status === "published" ? "Pause" : "Publish"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
