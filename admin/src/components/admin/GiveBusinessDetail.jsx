"use client";

/**
 * GiveBusinessDetail — the real LocalGifts business detail view, extracted
 * from the original `/admin/give/business/[id]/page.jsx` (Give Admin track
 * 02 TASK 2) so it can be reused verbatim from a SECOND entry point: direct
 * user request — `/admin/locations` gained a LocalChoice/LocalGifts toggle
 * (the old `/admin/locations` detail page was built entirely for
 * LocalChoice — deals, menu, "why selected", order/booking links — none of
 * which apply to a LocalGifts business), and the LocalGifts side of that
 * toggle needed a real, correct detail view rather than a second,
 * hand-rolled one. This is the SAME component/data/logic Give Admin's own
 * Business Detail already used — not a fork — parameterized only for where
 * "Back"/the breadcrumb should point and whether the (now redundant, when
 * already inside Locations) "Edit in Locations" link should show.
 */
import { useState } from "react";
import LocationLogoPanel from "@/components/admin/LocationLogoPanel";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, MapPin, ExternalLink, Loader2, CheckCircle2, XCircle, AlertTriangle, Gift as GiftIcon, Pencil, Upload, X, Star } from "lucide-react";
import { useGiveBusiness, useUpdateGiveBusinessCoordinates, useUpdateGiveBusinessNotes } from "@/hooks/useGiveBusiness";
import { useToggleLocation, useUpdateLocation, useUploadLocationImage, useDeleteLocationImage } from "@/hooks/useLocations";
import { getAdminBasePath } from "@/lib/adminPortal";
import PageHeader from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import FormDialog from "@/components/ui/form-dialog";
import GiveBusinessEditForm from "@/components/admin/GiveBusinessEditForm";
import LocationCardSlogan from "@/components/admin/LocationCardSlogan";
import AvailabilityPanel from "@/components/admin/AvailabilityPanel";
import GiveFindHereEditor from "@/components/admin/GiveFindHereEditor";
import GiveGooglePlaceEditor from "@/components/admin/GiveGooglePlaceEditor";
import { formatDate } from "@/utils";

const DAY_LABELS = {
  monday: "Monday", tuesday: "Tuesday", wednesday: "Wednesday", thursday: "Thursday",
  friday: "Friday", saturday: "Saturday", sunday: "Sunday",
};
const WEEKDAY_ORDER = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

const GiveReGeocodePicker = dynamic(() => import("@/components/admin/GiveReGeocodePicker"), {
  ssr: false, // Leaflet touches `window` at import time — same reason LocationForm.jsx dynamic-imports its own map picker
  loading: () => <div className="h-56 animate-pulse rounded-md border border-border bg-surface-muted" />,
});

const REASON_LABEL = {
  BUSINESS_NOT_LIVE: "Business is not LIVE (inactive)",
  INVALID_LOCATION: "Location has no valid coordinates",
  NO_ELIGIBLE_GIFTS: "No Give-eligible Gifts",
};

const GEOCODING_STATUS_STYLE = {
  VALID: { icon: CheckCircle2, className: "text-success" },
  NEEDS_REVIEW: { icon: AlertTriangle, className: "text-gold" },
  FAILED: { icon: XCircle, className: "text-destructive" },
};

const GIFT_STATUS_STYLE = {
  draft: "bg-muted text-muted-fg border-border",
  published: "bg-success/10 text-success border-success/20",
  paused: "bg-gold/10 text-gold border-gold/30",
};

/**
 * @param {{ id: string, backHref: string, backLabel?: string, parentLabel?: string, showEditInLocationsLink?: boolean }} props
 */
export default function GiveBusinessDetail({ id, backHref, backLabel = "Back", parentLabel = "Businesses", showEditInLocationsLink = true }) {
  // Direct user report — this component is reused from both
  // /admin/locations/[id]?product=lg and /admin/give/business/[id] (and
  // their /lg-admin/* re-exports); its own internal links ("Edit in
  // Locations", a Gift row) used to hardcode the classic /admin prefix
  // regardless, bouncing an /lg-admin visitor out of the portal.
  const adminBase = getAdminBasePath(usePathname());
  const { data: business, isLoading, isError, refetch: refetchBusiness } = useGiveBusiness(id);
  const toggleLocation = useToggleLocation();
  const updateCoordinates = useUpdateGiveBusinessCoordinates(id);
  const updateNotes = useUpdateGiveBusinessNotes(id);
  const updateLocation = useUpdateLocation();
  const uploadImage = useUploadLocationImage();
  const deleteImage = useDeleteLocationImage();

  const [editOpen, setEditOpen] = useState(false);
  const [editError, setEditError] = useState("");

  // Real bug caught by Give Admin's own original Playwright pass, preserved
  // here: `useToggleLocation()`'s optimistic update/invalidation only
  // touches `keys.locations.*` — this view reads a SEPARATE query,
  // `keys.giveBusiness.detail(id)`, which the toggle mutation has no reason
  // to know about. Explicitly refetching the whole detail once the toggle
  // resolves is the simplest fully-correct fix (rather than a partial
  // client-side patch that would also miss the derived
  // `selectable_for_give_reasons` change).
  async function handleToggleActive() {
    await toggleLocation.mutateAsync(id);
    await refetchBusiness();
  }

  const [showReGeocode, setShowReGeocode] = useState(false);
  const [notesDraft, setNotesDraft] = useState(null); // null = not yet edited, show server value
  const [notesSaved, setNotesSaved] = useState(false);

  if (isLoading) {
    return <div className="flex justify-center py-16"><Loader2 size={20} className="animate-spin text-muted-fg" /></div>;
  }
  if (isError || !business) {
    return (
      <>
        <PageHeader title="Business Detail" actions={<Button variant="outline" size="sm" className="cursor-pointer" asChild><Link href={backHref}><ArrowLeft size={14} />{backLabel}</Link></Button>} />
        <div className="p-6"><p className="text-sm text-destructive">Business not found.</p></div>
      </>
    );
  }

  const GeoIcon = GEOCODING_STATUS_STYLE[business.geocoding_status]?.icon ?? AlertTriangle;

  async function handleCommitCoordinates(coords, addressLabel) {
    try {
      await updateCoordinates.mutateAsync({ ...coords, address_label: addressLabel });
      setShowReGeocode(false);
    } catch {
      // error surfaced via updateCoordinates.isError below; dialog stays open so the admin can retry
    }
  }

  async function handleSaveNotes() {
    await updateNotes.mutateAsync(notesDraft ?? business.give_admin_notes ?? "");
    setNotesSaved(true);
    setTimeout(() => setNotesSaved(false), 2000);
  }

  // Direct user request ("it should show all info and admin be able to
  // edit any") — `useUpdateLocation()` invalidates the LocalChoice
  // `keys.locations.*` cache only (it has no reason to know this page reads
  // a separate `keys.giveBusiness.detail(id)` query) — same cross-cache
  // staleness `handleToggleActive` above already had to solve; same fix.
  async function handleSaveDetails(data) {
    setEditError("");
    try {
      await updateLocation.mutateAsync({ id, data });
      await refetchBusiness();
      setEditOpen(false);
    } catch (err) {
      setEditError(err.data?.error ?? err.data?.message ?? err.message ?? "Failed to save.");
    }
  }

  async function handleImageUpload(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    await uploadImage.mutateAsync({ id, file });
    await refetchBusiness();
  }

  async function handleImageDelete(url) {
    await deleteImage.mutateAsync({ id, url });
    await refetchBusiness();
  }

  return (
    <>
      <PageHeader
        title={business.name}
        description={
          <span className="flex items-center gap-1.5 text-xs">
            <Link href={backHref} className="hover:underline">{parentLabel}</Link>
            <span>›</span>
            <span className="text-charcoal">{business.name}</span>
          </span>
        }
        actions={
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-fg">{business.active ? "Active" : "Inactive"}</span>
              <Switch checked={business.active} onCheckedChange={handleToggleActive} disabled={toggleLocation.isPending} className="cursor-pointer" />
            </div>
            <Button size="sm" className="cursor-pointer bg-gold text-black hover:bg-gold-hover" onClick={() => { setEditError(""); setEditOpen(true); }}>
              <Pencil size={13} />
              <span className="hidden sm:inline">Edit</span>
            </Button>
            {showEditInLocationsLink && (
              <Button variant="outline" size="sm" className="cursor-pointer" asChild>
                <Link href={`${adminBase}/locations/${id}`}>
                  <ExternalLink size={14} />
                  <span className="hidden sm:inline">Edit in Locations</span>
                </Link>
              </Button>
            )}
            <Button variant="outline" size="sm" className="cursor-pointer" asChild>
              <Link href={backHref}>
                <ArrowLeft size={14} />
                <span className="hidden sm:inline">{backLabel}</span>
              </Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-6 p-6 lg:grid-cols-2">
        <div className="lg:col-span-2"><AvailabilityPanel target="location" id={id} /></div>
        {/* ── Status ─────────────────────────────────────────────────── */}
        <div className="space-y-3 lg:col-span-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-charcoal">Status</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-border bg-surface px-4 py-3">
              <p className="text-xs text-muted-fg">Business LIVE</p>
              <p className="mt-0.5 text-sm font-medium text-charcoal">{business.active ? "Active" : "Inactive"}</p>
            </div>
            <div className="rounded-lg border border-border bg-surface px-4 py-3">
              <p className="text-xs text-muted-fg">Onboarding status</p>
              <p className="mt-0.5 text-sm font-medium text-charcoal">
                {business.partner ? business.partner.onboarding_status : "— (no partner account)"}
              </p>
            </div>
          </div>
        </div>

        {/* ── Basic info ─────────────────────────────────────────────── */}
        <div className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-charcoal">Basic info</h2>
          <div className="rounded-lg border border-border bg-surface divide-y divide-border">
            {[
              { label: "Category", value: business.category },
              { label: "Website", value: business.website },
              { label: "Phone", value: business.contact?.phone },
              { label: "Email", value: business.contact?.email },
            ].map(({ label, value }) => (
              <div key={label} className="flex items-start justify-between gap-4 px-4 py-2.5">
                <span className="shrink-0 text-xs text-muted-fg">{label}</span>
                <span className="text-right text-xs font-medium text-charcoal">{value ?? "—"}</span>
              </div>
            ))}
          </div>
          <div className="rounded-lg border border-border bg-surface p-3 space-y-1.5">
            <p className="text-xs text-muted-fg">Description (NL)</p>
            <p className="text-xs text-charcoal">{business.description_nl || "—"}</p>
            <p className="pt-1.5 text-xs text-muted-fg">Description (EN)</p>
            <p className="text-xs text-charcoal">{business.description_en || "—"}</p>
          </div>
          <LocationCardSlogan key={business.id ?? id} location={{ ...business, id }} onSaved={refetchBusiness} />
        </div>

        {/* ── Opening hours ──────────────────────────────────────────── */}
        <div className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-charcoal">Opening hours</h2>
          <div className="rounded-lg border border-border bg-surface divide-y divide-border">
            {WEEKDAY_ORDER.map((day) => (
              <div key={day} className="flex items-center justify-between gap-4 px-4 py-2">
                <span className="text-xs text-muted-fg">{DAY_LABELS[day]}</span>
                <span className="text-xs font-medium text-charcoal">{business.weekly_hours ? ((business.weekly_hours[day] ?? []).map((p) => `${p.open}-${p.close}`).join(", ") || "Closed") : (business.opening_hours?.[day] || "Closed")}</span>
              </div>
            ))}
          </div>
        </div>

        {/* ── Location ───────────────────────────────────────────────── */}
        <div className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-charcoal">Location</h2>
          <div className="rounded-lg border border-border bg-surface divide-y divide-border">
            {[
              { label: "Address", value: business.location.address },
              { label: "Postcode", value: business.location.postcode },
              { label: "City", value: business.location.city },
              { label: "Coordinates", value: business.location.coordinates ? `${business.location.coordinates.lat}, ${business.location.coordinates.lng}` : null },
              { label: "Last edited", value: business.location.updated_at ? formatDate(business.location.updated_at) : null },
            ].map(({ label, value }) => (
              <div key={label} className="flex items-start justify-between gap-4 px-4 py-2.5">
                <span className="shrink-0 text-xs text-muted-fg">{label}</span>
                <span className="text-right text-xs font-medium text-charcoal">{value ?? "—"}</span>
              </div>
            ))}
            <div className="flex items-center justify-between gap-4 px-4 py-2.5">
              <span className="text-xs text-muted-fg">Geocoding status</span>
              <span className={`flex items-center gap-1 text-xs font-medium ${GEOCODING_STATUS_STYLE[business.geocoding_status]?.className ?? ""}`}>
                <GeoIcon size={13} />
                {business.geocoding_status}
              </span>
            </div>
          </div>
          <Button size="sm" variant="outline" className="cursor-pointer" onClick={() => setShowReGeocode((v) => !v)}>
            <MapPin size={13} />
            {showReGeocode ? "Cancel" : "Correct address / re-geocode"}
          </Button>
          {showReGeocode && (
            <div className="rounded-lg border border-border bg-surface p-3">
              <GiveReGeocodePicker
                initialAddress={business.location.address}
                currentCoordinates={business.location.coordinates}
                onCommit={handleCommitCoordinates}
                committing={updateCoordinates.isPending}
              />
              {updateCoordinates.isError && <p className="mt-2 text-xs text-destructive">Failed to save — try again.</p>}
            </div>
          )}
        </div>

        {/* ── Business preferences (Zaakvoorkeuren, client answer 10): what the business chose, read-only ── */}
        {business.business_preferences && (
          <div className="space-y-3" data-testid="admin-business-preferences">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-charcoal">Business preferences</h2>
            <div className="rounded-lg border border-border bg-surface divide-y divide-border">
              {business.business_preferences.groups.map((g) => {
                const on = g.options.filter((o) => o.selected);
                return (
                  <div key={g.key} className="px-4 py-3">
                    <p className="text-xs font-semibold text-muted-fg">{g.label_en} <span className="font-normal">({on.length}/{g.total})</span></p>
                    <p className="mt-0.5 text-sm text-charcoal">{on.length ? on.map((o) => o.label_en).join(", ") : "-"}</p>
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-muted-fg">Set by the business under More › Business preferences. Business-wide only; it never switches on fulfilment options for individual Gifts.</p>
          </div>
        )}

        {/* ── Give Settings ──────────────────────────────────────────── */}
        <div className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-charcoal">Give Settings</h2>
          <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
            <div className="flex items-center gap-2">
              {business.selectable_for_give ? (
                <CheckCircle2 size={16} className="text-success" />
              ) : (
                <XCircle size={16} className="text-destructive" />
              )}
              <span className="text-sm font-semibold text-charcoal">
                Selectable for Give: {business.selectable_for_give ? "Yes" : "No"}
              </span>
            </div>
            {!business.selectable_for_give && (
              <ul className="space-y-1.5">
                {business.selectable_for_give_reasons.map((reason) => (
                  <li key={reason} className="flex items-start gap-2 text-xs text-muted-fg">
                    <AlertTriangle size={12} className="mt-0.5 shrink-0 text-gold" />
                    <span>
                      {REASON_LABEL[reason] ?? reason} <span className="font-mono text-[10px] text-muted-fg/70">({reason})</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-[11px] text-muted-fg">
              Derived by the same engine the customer Give flow uses — not editable directly here. Correct the underlying source (business status, location, or Gift data) to change it.
            </p>
          </div>

          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-fg pt-2">Gifts ({business.gifts.length})</h3>
          <div className="rounded-lg border border-border bg-surface overflow-hidden">
            {business.gifts.length === 0 ? (
              <p className="px-4 py-4 text-center text-xs text-muted-fg">No Gifts at this business yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {business.gifts.map((gift) => (
                  <li key={gift.id}>
                    <Link href={`${adminBase}/give/gifts/${gift.id}`} className="flex items-center gap-2 px-4 py-2.5 hover:bg-surface-muted transition-colors">
                      <GiftIcon size={13} className="shrink-0 text-muted-fg" />
                      <span className="min-w-0 flex-1 truncate text-xs font-medium text-charcoal" title={gift.title_nl && gift.title_nl !== gift.title ? gift.title_nl : undefined}>{gift.title}</span>
                      <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] ${GIFT_STATUS_STYLE[gift.status] ?? "border-border text-muted-fg"}`}>{gift.status}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* ── Photos ─────────────────────────────────────────────────── */}
        <div className="space-y-3 lg:col-span-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-charcoal">Photos</h2>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-6">
            {(business.images ?? []).map((url, i) => (
              <div key={url} className="group relative aspect-square overflow-hidden rounded-lg border border-border bg-surface-muted">
                {/* eslint-disable-next-line @next/next/no-img-element -- merchant-uploaded photo, not a static asset */}
                <img src={url} alt="" className="size-full object-cover" />
                {i === 0 && (
                  <span className="absolute top-1 left-1 flex items-center gap-0.5 rounded-full bg-background/90 px-1.5 py-0.5 text-[9px] font-bold uppercase text-charcoal">
                    <Star size={9} className="fill-current" /> Cover
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => handleImageDelete(url)}
                  className="absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-destructive/90 text-white opacity-0 transition-opacity group-hover:opacity-100 cursor-pointer"
                >
                  <X size={11} />
                </button>
              </div>
            ))}
            <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-border text-muted-fg hover:border-gold/50 hover:text-charcoal transition-colors">
              {uploadImage.isPending ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
              <span className="text-[10px] font-medium">Add photo</span>
              <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} disabled={uploadImage.isPending} />
            </label>
          </div>
        </div>

        <GiveFindHereEditor businessId={id} setting={business.find_here} />

        <GiveGooglePlaceEditor businessId={id} setting={business.google_place} businessName={business.name} />

        {/* ── Store Page logo (#3, 24 Nov 2026): review the business upload or set / replace / remove it ── */}
        <div className="space-y-3 lg:col-span-2" id="logo">
          <LocationLogoPanel locationId={id} />
        </div>

        {/* ── Business notes ─────────────────────────────────────────── */}
        <div className="space-y-3 lg:col-span-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-charcoal">Business notes</h2>
          <Textarea
            rows={3}
            placeholder="Internal notes for this business (never shown to the business owner or customers)…"
            value={notesDraft ?? business.give_admin_notes ?? ""}
            onChange={(e) => setNotesDraft(e.target.value)}
            className="bg-surface"
          />
          <div className="flex items-center gap-2">
            <Button size="sm" className="cursor-pointer bg-gold text-black hover:bg-gold-hover" onClick={handleSaveNotes} disabled={updateNotes.isPending || notesDraft === null}>
              {updateNotes.isPending && <Loader2 size={13} className="animate-spin" />}
              Save notes
            </Button>
            {notesSaved && <span className="text-xs text-success">Saved.</span>}
          </div>
        </div>
      </div>

      <FormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        title="Edit business details"
        formId="edit-give-business-form"
        isSubmitting={updateLocation.isPending}
        submitLabel="Save changes"
      >
        <GiveBusinessEditForm id="edit-give-business-form" business={business} onSubmit={handleSaveDetails} />
        {editError && (
          <p className="mt-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{editError}</p>
        )}
      </FormDialog>
    </>
  );
}
