"use client";

import { useState, useEffect } from "react";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { getAdminBasePath } from "@/lib/adminPortal";
import { ArrowLeft, Plus, Pencil, Trash2, Loader2, Upload, FileText, Link, X, Star, Copy, Check, QrCode, ShieldCheck } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import {
  useLocation, useUpdateLocation, useToggleLocation,
  useLocationDeals, useCreateDeal, useUpdateDeal, useToggleDeal,
  useUploadDealImage, useDeleteDealImage,
  useUploadLocationImage, useDeleteLocationImage,
  useUploadMenuImage, useDeleteMenuImage,
  useUploadMenuPdf, useDeleteMenuPdf,
  useSetMenuLink, useDeleteMenuLink,
} from "@/hooks/useLocations";
import PageHeader from "@/components/admin/PageHeader";
import LocationForm from "@/components/forms/LocationForm";
import LocationCardSlogan from "@/components/admin/LocationCardSlogan";
import LocationStoreLinks from "@/components/admin/LocationStoreLinks";
import DealForm from "@/components/forms/DealForm";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import FormDialog from "@/components/ui/form-dialog";
import GiveBusinessDetail from "@/components/admin/GiveBusinessDetail";
import LocationLogoPanel from "@/components/admin/LocationLogoPanel";

const DEAL_TYPE_STYLE = {
  "Direct Benefit": "bg-gold/10 text-gold border-gold/20",
  "Loyalty Reward": "bg-blue-50 text-blue-600 border-blue-200",
  "Spend & Unlock": "bg-purple-50 text-purple-600 border-purple-200",
};

const VISIBILITY_STYLE = {
  public: "bg-green-50 text-green-600 border-green-200",
  login_required: "bg-amber-50 text-amber-600 border-amber-200",
  pass_required: "bg-red-50 text-red-600 border-red-200",
};

const REASON_SUGGESTIONS = [
  { nl: "Lokale kwaliteit", en: "Local quality" },
  { nl: "Goede service", en: "Good service" },
  { nl: "Duidelijk ledenvoordeel", en: "Clear member benefit" },
  { nl: "Sterke lokale ervaring", en: "Strong local experience" },
  { nl: "Goede sfeer", en: "Good atmosphere" },
  { nl: "Populaire lokale plek", en: "Popular local spot" },
  { nl: "Uniek aanbod", en: "Unique offer" },
  { nl: "Betrouwbare partner", en: "Reliable partner" },
  { nl: "Goede prijs-kwaliteit", en: "Good value" },
  { nl: "Makkelijk te bezoeken", en: "Easy to visit" },
];

const VISIBILITY_LABEL = {
  public: "Public",
  login_required: "Login required",
  pass_required: "Pass required",
};

const ACTION_TYPE_STYLE = {
  scan: "bg-slate-50 text-slate-600 border-slate-200",
  order: "bg-cyan-50 text-cyan-600 border-cyan-200",
  book: "bg-indigo-50 text-indigo-600 border-indigo-200",
};

const ACTION_TYPE_LABEL = {
  scan: "Scan",
  order: "Order",
  book: "Book",
};

const DAY_SHORT = {
  monday: "Mon", tuesday: "Tue", wednesday: "Wed", thursday: "Thu",
  friday: "Fri", saturday: "Sat", sunday: "Sun",
};

function formatBenefit(deal) {
  if (deal.benefit_value != null && deal.benefit_value !== "") {
    return deal.benefit_type === "percent" ? `${deal.benefit_value}% off` : `€${deal.benefit_value} off`;
  }
  return deal.benefit || null;
}

function formatValidWhen(deal) {
  const parts = [];
  if (Array.isArray(deal.valid_days) && deal.valid_days.length) {
    parts.push(deal.valid_days.map((d) => DAY_SHORT[d] ?? d).join(", "));
  }
  if (deal.valid_time_start || deal.valid_time_end) {
    parts.push(`${(deal.valid_time_start ?? "").slice(0, 5)}–${(deal.valid_time_end ?? "").slice(0, 5)}`);
  }
  if (parts.length) return parts.join(" · ");
  return deal.valid_when || null;
}

function formatWindow(deal) {
  if (!deal.start_date && !deal.end_date) return null;
  const f = (s) => (s ? String(s).slice(0, 10) : "…");
  return `${f(deal.start_date)} → ${f(deal.end_date)}`;
}

export default function LocationDetailPage() {
  const { id } = useParams();
  const router      = useRouter();
  const listHref    = getAdminBasePath(usePathname()) + "/locations";
  const searchParams = useSearchParams();
  const defaultTab  = searchParams.get("tab") ?? "details";

  const { data: location, isLoading } = useLocation(id);
  const { data: deals = [], isLoading: dealsLoading } = useLocationDeals(id);

  const updateLocation = useUpdateLocation();
  const toggleLocation = useToggleLocation();
  const createDeal     = useCreateDeal();
  const updateDeal     = useUpdateDeal();
  const toggleDeal     = useToggleDeal();
  const uploadDealImage = useUploadDealImage();
  const deleteDealImage = useDeleteDealImage();
  const uploadImage    = useUploadLocationImage();
  const deleteImage    = useDeleteLocationImage();
  const uploadMenuImage  = useUploadMenuImage();
  const deleteMenuImage  = useDeleteMenuImage();
  const uploadMenuPdf    = useUploadMenuPdf();
  const deleteMenuPdf    = useDeleteMenuPdf();
  const setMenuLink      = useSetMenuLink();
  const deleteMenuLink   = useDeleteMenuLink();

  const [editOpen, setEditOpen]     = useState(false);
  const [editError, setEditError]   = useState("");
  const [dealDialog, setDealDialog] = useState(null); // null | "create" | { deal }
  const [dealError, setDealError]   = useState("");
  const [dealImageError, setDealImageError] = useState(null); // { dealId, message }
  const [deleteConfirm, setDeleteConfirm]     = useState(null); // image url
  const [deleteMenuImgConfirm, setDeleteMenuImgConfirm] = useState(null);
  const [menuLinkInput, setMenuLinkInput]     = useState("");

  const [scanUrlCopied,   setScanUrlCopied]   = useState(false);
  const [claimUrlCopied,  setClaimUrlCopied]  = useState(false);
  const [acceptUrlCopied, setAcceptUrlCopied] = useState(false);

  const [whyIntroNl,   setWhyIntroNl]   = useState("");
  const [whyIntroEn,   setWhyIntroEn]   = useState("");
  const [whyReason1Nl, setWhyReason1Nl] = useState("");
  const [whyReason1En, setWhyReason1En] = useState("");
  const [whyReason2Nl, setWhyReason2Nl] = useState("");
  const [whyReason2En, setWhyReason2En] = useState("");
  const [whyReason3Nl, setWhyReason3Nl] = useState("");
  const [whyReason3En, setWhyReason3En] = useState("");

  useEffect(() => {
    if (location) {
      setWhyIntroNl(location.why_selected_intro_nl ?? "");
      setWhyIntroEn(location.why_selected_intro_en ?? "");
      setWhyReason1Nl(location.why_selected_reason_1_nl ?? "");
      setWhyReason1En(location.why_selected_reason_1_en ?? "");
      setWhyReason2Nl(location.why_selected_reason_2_nl ?? "");
      setWhyReason2En(location.why_selected_reason_2_en ?? "");
      setWhyReason3Nl(location.why_selected_reason_3_nl ?? "");
      setWhyReason3En(location.why_selected_reason_3_en ?? "");
    }
  }, [location]);

  const handleUpdateLocation = async (values) => {
    setEditError("");
    try {
      await updateLocation.mutateAsync({ id, data: values });
      setEditOpen(false);
    } catch (err) {
      setEditError(err.data?.error ?? err.message ?? "Failed to update.");
    }
  };

  const handleCreateDeal = async (values) => {
    setDealError("");
    try {
      await createDeal.mutateAsync({ locationId: id, data: values });
      setDealDialog(null);
    } catch (err) {
      setDealError(err.data?.error ?? err.message ?? "Failed to create deal.");
    }
  };

  const handleUpdateDeal = async (values) => {
    setDealError("");
    try {
      await updateDeal.mutateAsync({ locationId: id, dealId: dealDialog.deal.id, data: values });
      setDealDialog(null);
    } catch (err) {
      setDealError(err.data?.error ?? err.message ?? "Failed to update deal.");
    }
  };

  const handleDealImageUpload = async (e, dealId) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDealImageError(null);
    try {
      await uploadDealImage.mutateAsync({ locationId: id, dealId, file });
    } catch (err) {
      setDealImageError({ dealId, message: err.data?.error ?? err.message ?? "Failed to upload image." });
    }
    e.target.value = "";
  };

  const handleDeleteDealImage = async (dealId) => {
    await deleteDealImage.mutateAsync({ locationId: id, dealId });
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await uploadImage.mutateAsync({ id, file });
    e.target.value = "";
  };

  const handleDeleteImage = async (url) => {
    await deleteImage.mutateAsync({ id, url });
    setDeleteConfirm(null);
  };

  const handleMenuImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await uploadMenuImage.mutateAsync({ id, file });
    e.target.value = "";
  };

  const handleDeleteMenuImage = async (url) => {
    await deleteMenuImage.mutateAsync({ id, url });
    setDeleteMenuImgConfirm(null);
  };

  const handleMenuPdfUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await uploadMenuPdf.mutateAsync({ id, file });
    e.target.value = "";
  };

  const handleSaveMenuLink = async () => {
    if (!menuLinkInput.trim()) return;
    await setMenuLink.mutateAsync({ id, url: menuLinkInput.trim() });
    setMenuLinkInput("");
  };

  const handleSaveWhySelected = async () => {
    await updateLocation.mutateAsync({
      id,
      data: {
        why_selected_intro_nl:    whyIntroNl    || null,
        why_selected_intro_en:    whyIntroEn    || null,
        why_selected_reason_1_nl: whyReason1Nl  || null,
        why_selected_reason_1_en: whyReason1En  || null,
        why_selected_reason_2_nl: whyReason2Nl  || null,
        why_selected_reason_2_en: whyReason2En  || null,
        why_selected_reason_3_nl: whyReason3Nl  || null,
        why_selected_reason_3_en: whyReason3En  || null,
      },
    });
  };

  const takenPositions = deals.map((d) => d.position);

  // Direct user request — the LocalChoice/LocalGifts toggle on the list
  // page (`/admin/locations`) carries into the detail view too via this
  // same `?product=lg` marker: a LocalGifts business gets the real
  // LocalGifts detail view (`GiveBusinessDetail` — status/onboarding,
  // location+geocoding, Give eligibility+Gifts, notes), not this page's
  // LocalChoice-shaped one (deals, menu, "why selected", order/booking
  // links — none of which apply to a LocalGifts business). All of this
  // page's own hooks above still run unconditionally either way (React's
  // rules of hooks) — only the render output branches here, before the
  // LocalChoice-specific loading/not-found checks below.
  if (searchParams.get("product") === "lg") {
    return <GiveBusinessDetail id={id} backHref={`${listHref}?product=lg`} backLabel="Locations" parentLabel="Locations" showEditInLocationsLink={false} />;
  }

  if (isLoading) {
    return (
      <>
        <PageHeader title="Location" />
        <div className="flex items-center justify-center p-16">
          <Loader2 className="animate-spin text-muted-fg" size={24} />
        </div>
      </>
    );
  }

  if (!location) {
    return (
      <>
        <PageHeader title="Not found" />
        <p className="p-6 text-sm text-muted-fg">Location not found.</p>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={location.name}
        description={<span className="hidden sm:block">{[location.address, typeof location.city === "string" ? location.city : location.city?.name].filter((x, i, arr) => x && !(i > 0 && String(arr[0] ?? "").includes(x))).join(", ")}</span>}
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" className="cursor-pointer" onClick={() => router.push(listHref)}>
              <ArrowLeft size={14} />
              <span className="hidden sm:inline">Back</span>
            </Button>
            <Button size="sm" className="cursor-pointer bg-gold text-black hover:bg-gold-hover"
              onClick={() => { setEditError(""); setEditOpen(true); }}>
              <Pencil size={14} />
              <span className="hidden sm:inline">Edit</span>
            </Button>
          </div>
        }
      />

      <div className="p-6">
        <Tabs defaultValue={defaultTab}>
          {/* Tabs row — toggle visible only on desktop */}
          <div className="mb-4 flex items-center justify-between gap-4">
            <TabsList>
              <TabsTrigger value="details" className="cursor-pointer">Details</TabsTrigger>
              <TabsTrigger value="deals" className="cursor-pointer">Deals ({deals.length})</TabsTrigger>
              <TabsTrigger value="images" className="cursor-pointer">Images ({location.images?.length ?? 0})</TabsTrigger>
              <TabsTrigger value="logo" className="cursor-pointer">Logo</TabsTrigger>
              <TabsTrigger value="menu" className="cursor-pointer">Menu ({(location.menu?.images?.length ?? 0) + (location.menu?.pdf_url ? 1 : 0) + (location.menu?.external_link ? 1 : 0)})</TabsTrigger>
              <TabsTrigger value="why-selected" className="cursor-pointer">Why selected?</TabsTrigger>
            </TabsList>
            <div className="hidden sm:flex items-center gap-2 shrink-0">
              <span className="text-xs text-muted-fg">{location.active ? "Active" : "Inactive"}</span>
              <Switch
                checked={location.active}
                onCheckedChange={() => toggleLocation.mutate(id)}
                disabled={toggleLocation.isPending}
                size="sm"
                className="cursor-pointer"
              />
            </div>
          </div>

          {/* ── Details tab ── */}
          <TabsContent value="details">
            <div className="rounded-lg border border-border bg-surface divide-y divide-border">
              {[
                { label: "Main Category", value: location.main_category?.name ?? null },
                { label: "Primary Label", value: location.primary_label?.name ?? location.category ?? null },
                { label: "Address",  value: location.address ?? null },
                { label: "City",     value: location.city ?? null },
                { label: "Partner",  value: location.partner?.name },
                { label: "Phone",    value: location.contact?.phone },
                { label: "Email",    value: location.contact?.email },
                { label: "Slug",     value: location.slug },
              ].map(({ label, value }) => (
                <div key={label} className="flex items-start justify-between gap-4 px-4 py-2.5">
                  <span className="text-xs text-muted-fg shrink-0">{label}</span>
                  <span className="text-xs font-medium text-charcoal text-right">{value ?? "—"}</span>
                </div>
              ))}
              {(location.secondary_labels?.length > 0) && (
                <div className="flex items-start justify-between gap-4 px-4 py-2.5">
                  <span className="text-xs text-muted-fg shrink-0">Secondary Labels</span>
                  <div className="flex flex-wrap justify-end gap-1">
                    {location.secondary_labels.map((l) => (
                      <span key={l.id} className="rounded-full border border-border bg-surface-muted px-2 py-0.5 text-xs text-charcoal">
                        {l.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                <span className="text-xs text-muted-fg shrink-0">Rating</span>
                <div className="flex items-center gap-0.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star
                      key={star}
                      size={14}
                      strokeWidth={1.5}
                      className={(location.rating ?? 0) >= star ? "text-gold" : "text-muted-fg/30"}
                      fill={(location.rating ?? 0) >= star ? "currentColor" : "none"}
                    />
                  ))}
                  <span className="ml-1.5 text-xs text-muted-fg tabular-nums">
                    {(location.rating ?? 0) > 0 ? `${location.rating} / 5` : "Not rated"}
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                <span className="text-xs text-muted-fg shrink-0">Rating count</span>
                <span className="text-xs font-medium text-charcoal tabular-nums">
                  {(location.rating_count ?? 0).toLocaleString()}
                </span>
              </div>
              <div className="flex items-start justify-between gap-4 px-4 py-2.5">
                <span className="text-xs text-muted-fg shrink-0">Website</span>
                {location.website ? (
                  <a href={location.website} target="_blank" rel="noopener noreferrer"
                    className="text-xs font-medium text-gold hover:text-gold-hover underline underline-offset-2 text-right break-all">
                    {location.website}
                  </a>
                ) : (
                  <span className="text-xs font-medium text-charcoal">—</span>
                )}
              </div>
              {/* Toggle — mobile only */}
              <div className="flex items-center justify-between px-4 py-2.5 sm:hidden">
                <span className="text-xs text-muted-fg">Active</span>
                <Switch
                  checked={location.active}
                  onCheckedChange={() => toggleLocation.mutate(id)}
                  disabled={toggleLocation.isPending}
                  size="sm"
                  className="cursor-pointer"
                />
              </div>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-border bg-surface p-3">
                <p className="mb-1.5 text-xs text-muted-fg">Description (NL)</p>
                <p className="text-sm text-charcoal leading-relaxed">{location.description_nl ?? "—"}</p>
              </div>
              <div className="rounded-lg border border-border bg-surface p-3">
                <p className="mb-1.5 text-xs text-muted-fg">Description (EN)</p>
                <p className="text-sm text-charcoal leading-relaxed">{location.description_en ?? "—"}</p>
              </div>
            </div>

            <LocationStoreLinks key={`links-${location.id}`} location={location} />

            <LocationCardSlogan key={location.id} location={location} />

            {/* Scan URL */}
            {location.scan_url && (
              <div className="mt-3 rounded-lg border border-border bg-surface p-4">
                <p className="mb-1 text-xs font-medium uppercase tracking-wider text-muted-fg">Vendor Scan URL</p>
                <p className="mb-3 text-xs text-muted-fg">
                  Share this link with the vendor. They open it on their phone — a camera appears, they scan the
                  customer&apos;s QR code, and the result is logged automatically against this location.
                </p>
                <div className="flex items-center gap-2">
                  <div className="flex-1 rounded-md border border-border bg-surface-muted px-3 py-2 font-mono text-xs text-charcoal break-all select-all">
                    {location.scan_url}
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="shrink-0 cursor-pointer gap-1.5"
                    onClick={() => {
                      navigator.clipboard.writeText(location.scan_url);
                      setScanUrlCopied(true);
                      setTimeout(() => setScanUrlCopied(false), 2000);
                    }}
                  >
                    {scanUrlCopied ? <Check size={13} className="text-success" /> : <Copy size={13} />}
                    {scanUrlCopied ? "Copied" : "Copy"}
                  </Button>
                </div>
              </div>
            )}

            {/* Claim QR */}
            {location.claim_url && (
              <div className="mt-3 rounded-lg border border-border bg-surface p-4">
                <p className="mb-1 text-xs font-medium uppercase tracking-wider text-muted-fg flex items-center gap-1.5">
                  <QrCode size={12} /> Claim QR Code
                </p>
                <p className="mb-4 text-xs text-muted-fg">
                  Print or display this QR code at the venue. Customers scan it to claim a benefit from their Locals Choice pass.
                </p>
                <div className="flex flex-col items-start gap-3">
                  <div className="rounded-lg border border-border p-2 bg-white">
                    <QRCodeSVG value={location.claim_url} size={120} level="M" />
                  </div>
                  <div className="flex w-full items-center gap-2">
                    <div className="flex-1 rounded-md border border-border bg-surface-muted px-3 py-2 font-mono text-xs text-charcoal break-all select-all">
                      {location.claim_url}
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="shrink-0 cursor-pointer gap-1.5"
                      onClick={() => {
                        navigator.clipboard.writeText(location.claim_url);
                        setClaimUrlCopied(true);
                        setTimeout(() => setClaimUrlCopied(false), 2000);
                      }}
                    >
                      {claimUrlCopied ? <Check size={13} className="text-success" /> : <Copy size={13} />}
                      {claimUrlCopied ? "Copied" : "Copy"}
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* Accept Benefit */}
            {location.accept_url ? (
              <div className="mt-3 rounded-lg border border-border bg-surface p-4">
                <p className="mb-1 text-xs font-medium uppercase tracking-wider text-muted-fg flex items-center gap-1.5">
                  <ShieldCheck size={12} /> Benefit Accept Screen
                </p>
                <p className="mb-4 text-xs text-muted-fg">
                  The vendor opens this on their phone to review pending claims for their locations and accept or
                  reject each one after scanning.
                </p>
                <div className="flex flex-col items-start gap-3">
                  <div className="rounded-lg border border-border p-2 bg-white">
                    <QRCodeSVG value={location.accept_url} size={120} level="M" />
                  </div>
                  <div className="flex w-full items-center gap-2">
                    <div className="flex-1 rounded-md border border-border bg-surface-muted px-3 py-2 font-mono text-xs text-charcoal break-all select-all">
                      {location.accept_url}
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="shrink-0 cursor-pointer gap-1.5"
                      onClick={() => {
                        navigator.clipboard.writeText(location.accept_url);
                        setAcceptUrlCopied(true);
                        setTimeout(() => setAcceptUrlCopied(false), 2000);
                      }}
                    >
                      {acceptUrlCopied ? <Check size={13} className="text-success" /> : <Copy size={13} />}
                      {acceptUrlCopied ? "Copied" : "Copy"}
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-3 rounded-lg border border-dashed border-border bg-surface p-4">
                <p className="mb-1 text-xs font-medium uppercase tracking-wider text-muted-fg flex items-center gap-1.5">
                  <ShieldCheck size={12} /> Benefit Accept Screen
                </p>
                <p className="text-xs text-muted-fg">
                  This location isn&apos;t linked to a partner yet, so there&apos;s no accept dashboard link to show.
                </p>
              </div>
            )}
          </TabsContent>

          {/* ── Deals tab ── */}
          <TabsContent value="deals">
            <div className="mb-4 flex justify-end">
              <Button
                size="sm"
                disabled={deals.length >= 3}
                className="cursor-pointer bg-gold text-black hover:bg-gold-hover disabled:opacity-50"
                onClick={() => { setDealError(""); setDealDialog("create"); }}
              >
                <Plus size={14} /> Add deal
              </Button>
            </div>

            {dealsLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 2 }).map((_, i) => (
                  <div key={i} className="h-20 animate-pulse rounded-lg border border-border bg-surface" />
                ))}
              </div>
            ) : deals.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-fg">No deals yet. Add up to 3.</p>
            ) : (
              <div className="space-y-3">
                {deals.map((deal) => (
                  <div key={deal.id} className="rounded-lg border border-border bg-surface p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 flex-1 gap-3">
                        {/* Image thumbnail + controls */}
                        <div className="shrink-0">
                          {deal.image_url ? (
                            <div className="group relative h-16 w-16 overflow-hidden rounded-md border border-border bg-surface-muted">
                              <img src={deal.image_url} alt="" className="h-full w-full object-cover" />
                              <button
                                onClick={() => handleDeleteDealImage(deal.id)}
                                disabled={deleteDealImage.isPending && deleteDealImage.variables?.dealId === deal.id}
                                className="absolute right-1 top-1 cursor-pointer rounded bg-black/60 p-1 text-white transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 hover:bg-destructive disabled:opacity-50"
                              >
                                <Trash2 size={11} />
                              </button>
                            </div>
                          ) : (
                            <label className="flex h-16 w-16 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border text-muted-fg hover:bg-surface-muted">
                              <input type="file" accept="image/jpeg,image/jpg,image/png,image/webp" className="hidden" onChange={(e) => handleDealImageUpload(e, deal.id)} />
                              {uploadDealImage.isPending && uploadDealImage.variables?.dealId === deal.id
                                ? <Loader2 size={14} className="animate-spin" />
                                : <Upload size={14} />}
                              <span className="text-[10px]">Image</span>
                            </label>
                          )}
                          {dealImageError?.dealId === deal.id && (
                            <p className="mt-1 w-16 text-[10px] leading-tight text-destructive">{dealImageError.message}</p>
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-medium text-muted-fg">#{deal.position}</span>
                            {deal.deal_type && (
                              <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${DEAL_TYPE_STYLE[deal.deal_type] ?? ""}`}>
                                {deal.deal_type}
                              </span>
                            )}
                            <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${VISIBILITY_STYLE[deal.visibility] ?? VISIBILITY_STYLE.public}`}>
                              {VISIBILITY_LABEL[deal.visibility] ?? VISIBILITY_LABEL.public}
                            </span>
                            <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${ACTION_TYPE_STYLE[deal.action_type] ?? ACTION_TYPE_STYLE.scan}`}>
                              {ACTION_TYPE_LABEL[deal.action_type] ?? ACTION_TYPE_LABEL.scan}
                            </span>
                          </div>
                          <p className="mt-1 text-sm font-medium text-charcoal">{deal.title_en}</p>
                          <p className="text-xs text-muted-fg">{deal.title_nl}</p>
                          {deal.trigger_moment && <p className="mt-1 text-xs text-charcoal">X: {deal.trigger_moment}{deal.spend_threshold ? ` (€${deal.spend_threshold})` : ""}</p>}
                          {formatValidWhen(deal) && <p className="text-xs text-muted-fg">Z: {formatValidWhen(deal)}</p>}
                          {formatBenefit(deal) && <p className="text-xs text-charcoal font-medium">Y: {formatBenefit(deal)}</p>}
                          {Array.isArray(deal.checkpoints) && deal.checkpoints.length > 0 && (
                            <p className="text-xs text-purple-600">{deal.checkpoints.length} unlock tier{deal.checkpoints.length > 1 ? "s" : ""}</p>
                          )}
                          {formatWindow(deal) && <p className="mt-0.5 text-[11px] text-muted-fg">Active: {formatWindow(deal)}</p>}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Switch
                          checked={deal.active}
                          onCheckedChange={() => toggleDeal.mutate({ locationId: id, dealId: deal.id })}
                          size="sm"
                          className="cursor-pointer"
                        />
                        <button
                          onClick={() => { setDealError(""); setDealDialog({ deal }); }}
                          className="cursor-pointer rounded p-1 text-muted-fg hover:bg-surface-muted hover:text-charcoal transition-colors"
                        >
                          <Pencil size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>

          {/* ── Images tab ── */}
          <TabsContent value="images">
            <div className="mb-4 flex justify-end">
              <label className="cursor-pointer">
                <input type="file" accept="image/jpeg,image/jpg,image/png,image/webp" className="hidden" onChange={handleImageUpload} />
                <span className={`inline-flex items-center gap-1.5 rounded-4xl bg-gold px-3 py-1.5 text-sm font-medium text-black hover:bg-gold-hover transition-colors ${uploadImage.isPending ? "opacity-60 pointer-events-none" : ""}`}>
                  {uploadImage.isPending ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                  {uploadImage.isPending ? "Uploading" : "Upload image"}
                </span>
              </label>
            </div>

            {!location.images?.length ? (
              <p className="py-10 text-center text-sm text-muted-fg">No images yet.</p>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {location.images.map((url) => (
                  <div key={url} className="group relative aspect-video overflow-hidden rounded-lg border border-border bg-surface-muted">
                    <img src={url} alt="" className="h-full w-full object-cover" />
                    <button
                      onClick={() => setDeleteConfirm(url)}
                      className="absolute right-2 top-2 cursor-pointer rounded-md bg-black/60 p-1.5 text-white transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 hover:bg-destructive"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>

          {/* ── Logo tab (#3, 24 Nov 2026): review the business upload or set / replace / remove it directly ── */}
          <TabsContent value="logo">
            <LocationLogoPanel locationId={id} />
          </TabsContent>

          {/* ── Menu tab ── */}
          <TabsContent value="menu">
            <div className="space-y-6">

              {/* Menu images */}
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-medium text-charcoal">Menu images</h3>
                  <label className="cursor-pointer">
                    <input type="file" accept="image/jpeg,image/jpg,image/png,image/webp" className="hidden" onChange={handleMenuImageUpload} />
                    <span className={`inline-flex items-center gap-1.5 rounded-4xl bg-gold px-3 py-1.5 text-sm font-medium text-black hover:bg-gold-hover transition-colors ${uploadMenuImage.isPending ? "opacity-60 pointer-events-none" : ""}`}>
                      {uploadMenuImage.isPending ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                      {uploadMenuImage.isPending ? "Uploading" : "Upload"}
                    </span>
                  </label>
                </div>
                {!location.menu?.images?.length ? (
                  <p className="py-6 text-center text-sm text-muted-fg rounded-lg border border-dashed border-border">No menu images yet.</p>
                ) : (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {location.menu.images.map((url) => (
                      <div key={url} className="group relative aspect-video overflow-hidden rounded-lg border border-border bg-surface-muted">
                        <img src={url} alt="" className="h-full w-full object-cover" />
                        <button
                          onClick={() => setDeleteMenuImgConfirm(url)}
                          className="absolute right-2 top-2 cursor-pointer rounded-md bg-black/60 p-1.5 text-white transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 hover:bg-destructive"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Menu PDF */}
              <div className="rounded-lg border border-border bg-surface p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-medium text-charcoal">Menu PDF</h3>
                  <label className="cursor-pointer">
                    <input type="file" accept="application/pdf" className="hidden" onChange={handleMenuPdfUpload} />
                    <span className={`inline-flex items-center gap-1.5 rounded-4xl bg-gold px-3 py-1.5 text-sm font-medium text-black hover:bg-gold-hover transition-colors ${uploadMenuPdf.isPending ? "opacity-60 pointer-events-none" : ""}`}>
                      {uploadMenuPdf.isPending ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                      {uploadMenuPdf.isPending ? "Uploading" : location.menu?.pdf_url ? "Replace" : "Upload PDF"}
                    </span>
                  </label>
                </div>
                {location.menu?.pdf_url ? (
                  <div className="flex items-center justify-between gap-3 rounded-md bg-surface-muted px-3 py-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText size={14} className="text-muted-fg shrink-0" />
                      <a href={location.menu.pdf_url} target="_blank" rel="noopener noreferrer"
                        className="text-xs text-gold hover:text-gold-hover underline underline-offset-2 truncate">
                        View PDF
                      </a>
                    </div>
                    <button
                      onClick={() => deleteMenuPdf.mutate(id)}
                      disabled={deleteMenuPdf.isPending}
                      className="cursor-pointer shrink-0 rounded p-1 text-muted-fg hover:text-destructive transition-colors disabled:opacity-50"
                    >
                      {deleteMenuPdf.isPending ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-muted-fg">No PDF uploaded.</p>
                )}
              </div>

              {/* External link */}
              <div className="rounded-lg border border-border bg-surface p-4">
                <h3 className="mb-3 text-sm font-medium text-charcoal">External menu / order link</h3>
                {location.menu?.external_link ? (
                  <div className="flex items-center justify-between gap-3 rounded-md bg-surface-muted px-3 py-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Link size={14} className="text-muted-fg shrink-0" />
                      <a href={location.menu.external_link} target="_blank" rel="noopener noreferrer"
                        className="text-xs text-gold hover:text-gold-hover underline underline-offset-2 truncate">
                        {location.menu.external_link}
                      </a>
                    </div>
                    <button
                      onClick={() => deleteMenuLink.mutate(id)}
                      disabled={deleteMenuLink.isPending}
                      className="cursor-pointer shrink-0 rounded p-1 text-muted-fg hover:text-destructive transition-colors disabled:opacity-50"
                    >
                      {deleteMenuLink.isPending ? <Loader2 size={13} className="animate-spin" /> : <X size={13} />}
                    </button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={menuLinkInput}
                      onChange={(e) => setMenuLinkInput(e.target.value)}
                      placeholder="https://example.com/menu"
                      className="flex-1 rounded-md border border-border bg-white px-3 py-1.5 text-xs text-charcoal placeholder:text-muted-fg focus:outline-none focus:ring-1 focus:ring-gold"
                      onKeyDown={(e) => e.key === "Enter" && handleSaveMenuLink()}
                    />
                    <Button
                      size="sm"
                      onClick={handleSaveMenuLink}
                      disabled={!menuLinkInput.trim() || setMenuLink.isPending}
                      className="cursor-pointer bg-gold text-black hover:bg-gold-hover disabled:opacity-50"
                    >
                      {setMenuLink.isPending ? <Loader2 size={13} className="animate-spin" /> : "Save"}
                    </Button>
                  </div>
                )}
              </div>

            </div>
          </TabsContent>

          {/* ── Why selected? tab ── */}
          <TabsContent value="why-selected">
            <div className="space-y-4">
              <div className="rounded-lg border border-border bg-surface p-4">
                <p className="mb-3 text-xs text-muted-fg">Explain briefly why this location is part of LOCALS CHOICE.</p>

                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-charcoal">Intro text (NL)</label>
                      <textarea
                        rows={3}
                        value={whyIntroNl}
                        onChange={(e) => setWhyIntroNl(e.target.value)}
                        placeholder="Deze locatie maakt deel uit van LOCALS CHOICE omdat het een sterke lokale ervaring biedt, duidelijke extra waarde voor leden en een kwaliteitsniveau dat bij het platform past."
                        className="w-full resize-y rounded-md border border-border bg-white px-3 py-2 text-sm text-charcoal placeholder:text-muted-fg focus:outline-none focus:ring-1 focus:ring-gold"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-charcoal">Intro text (EN)</label>
                      <textarea
                        rows={3}
                        value={whyIntroEn}
                        onChange={(e) => setWhyIntroEn(e.target.value)}
                        placeholder="This location is part of LOCALS CHOICE because it offers a strong local experience, clear extra value for members and a quality standard that fits the platform."
                        className="w-full resize-y rounded-md border border-border bg-white px-3 py-2 text-sm text-charcoal placeholder:text-muted-fg focus:outline-none focus:ring-1 focus:ring-gold"
                      />
                    </div>
                  </div>

                  {[
                    { label: "Selection reason 1", nlValue: whyReason1Nl, setNl: setWhyReason1Nl, enValue: whyReason1En, setEn: setWhyReason1En },
                    { label: "Selection reason 2", nlValue: whyReason2Nl, setNl: setWhyReason2Nl, enValue: whyReason2En, setEn: setWhyReason2En },
                    { label: "Selection reason 3", nlValue: whyReason3Nl, setNl: setWhyReason3Nl, enValue: whyReason3En, setEn: setWhyReason3En },
                  ].map(({ label, nlValue, setNl, enValue, setEn }) => {
                    const selectSuggestion = (suggestion) => {
                      setNl(suggestion.nl);
                      setEn(suggestion.en);
                    };
                    const isSelected = (suggestion) => nlValue === suggestion.nl && enValue === suggestion.en;

                    return (
                      <div key={label} className="space-y-1.5">
                        <label className="text-xs font-medium text-charcoal">{label}</label>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <input
                            type="text"
                            value={nlValue}
                            onChange={(e) => setNl(e.target.value)}
                            placeholder="bijv. Lokale kwaliteit"
                            className="w-full rounded-md border border-border bg-white px-3 py-1.5 text-sm text-charcoal placeholder:text-muted-fg focus:outline-none focus:ring-1 focus:ring-gold"
                          />
                          <input
                            type="text"
                            value={enValue}
                            onChange={(e) => setEn(e.target.value)}
                            placeholder="e.g. Local quality"
                            className="w-full rounded-md border border-border bg-white px-3 py-1.5 text-sm text-charcoal placeholder:text-muted-fg focus:outline-none focus:ring-1 focus:ring-gold"
                          />
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {REASON_SUGGESTIONS.map((suggestion) => (
                            <button
                              key={suggestion.en}
                              type="button"
                              onClick={() => selectSuggestion(suggestion)}
                              className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors cursor-pointer ${
                                isSelected(suggestion)
                                  ? "border-gold bg-gold/10 text-charcoal font-medium"
                                  : "border-border bg-surface text-muted-fg hover:border-gold/50 hover:text-charcoal"
                              }`}
                              title={`${suggestion.nl} / ${suggestion.en}`}
                            >
                              {suggestion.nl} / {suggestion.en}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-5 flex justify-end">
                  <Button
                    size="sm"
                    onClick={handleSaveWhySelected}
                    disabled={updateLocation.isPending}
                    className="cursor-pointer bg-gold text-black hover:bg-gold-hover disabled:opacity-50"
                  >
                    {updateLocation.isPending ? <Loader2 size={13} className="animate-spin" /> : "Save"}
                  </Button>
                </div>
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </div>

      {/* Edit location dialog */}
      <FormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        title="Edit location"
        formId="edit-location-form"
        isSubmitting={updateLocation.isPending}
      >
        <LocationForm
          id="edit-location-form"
          defaultValues={location}
          onSubmit={handleUpdateLocation}
          error={editError}
        />
      </FormDialog>

      {/* Create / edit deal dialog */}
      <FormDialog
        open={!!dealDialog}
        onOpenChange={(o) => !o && setDealDialog(null)}
        title={dealDialog?.deal ? "Edit deal" : "Add deal"}
        formId="deal-form"
        isSubmitting={createDeal.isPending || updateDeal.isPending}
        submitLabel={dealDialog?.deal ? "Save deal" : "Create deal"}
      >
        <DealForm
          id="deal-form"
          defaultValues={dealDialog?.deal}
          onSubmit={dealDialog?.deal ? handleUpdateDeal : handleCreateDeal}
          error={dealError}
          takenPositions={takenPositions}
          location={location}
        />
      </FormDialog>

      {/* Delete image confirm dialog */}
      <Dialog open={!!deleteConfirm} onOpenChange={(o) => !o && setDeleteConfirm(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Delete image?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-fg">This cannot be undone.</p>
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="outline" size="sm" className="cursor-pointer" onClick={() => setDeleteConfirm(null)}>Cancel</Button>
            <Button size="sm" variant="destructive" className="cursor-pointer"
              onClick={() => handleDeleteImage(deleteConfirm)}
              disabled={deleteImage.isPending}>
              {deleteImage.isPending ? <Loader2 size={13} className="animate-spin" /> : "Delete"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete menu image confirm dialog */}
      <Dialog open={!!deleteMenuImgConfirm} onOpenChange={(o) => !o && setDeleteMenuImgConfirm(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Delete menu image?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-fg">This cannot be undone.</p>
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="outline" size="sm" className="cursor-pointer" onClick={() => setDeleteMenuImgConfirm(null)}>Cancel</Button>
            <Button size="sm" variant="destructive" className="cursor-pointer"
              onClick={() => handleDeleteMenuImage(deleteMenuImgConfirm)}
              disabled={deleteMenuImage.isPending}>
              {deleteMenuImage.isPending ? <Loader2 size={13} className="animate-spin" /> : "Delete"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
