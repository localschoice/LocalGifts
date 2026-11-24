"use client";

import { searchAddresses, resolveAddress } from "@/lib/googleAddressSearch";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Trash2, Upload, Plus, Star, Menu } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { profileSchema, WEEKDAYS } from "@/lib/validations/business-profile";
import {
  useUpdateLocationProfile,
  useUploadProfileImage,
  useDeleteProfileImage,
  useSetCoverImage,
  useOfferMainCategories,
  useLocationAreas,
  useSpecialDates,
  useCreateSpecialDate,
  useDeleteSpecialDate,
} from "@/hooks/useBusiness";
import PageHeader from "@/components/admin/PageHeader";
import LocationPreviewCard from "@/components/business/LocationPreviewCard";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const LocationMapPicker = dynamic(() => import("@/components/forms/LocationMapPicker"), {
  ssr: false,
  loading: () => <div className="h-64 animate-pulse rounded-md border border-border bg-surface-muted" />,
});

const FORM_ID = "profile-editor-form";

const SECTIONS = [
  { key: "basic", label: "Basic info" },
  { key: "contact", label: "Contact" },
  { key: "address", label: "Address" },
  { key: "hours", label: "Opening hours" },
  { key: "specialDates", label: "Special dates" },
  { key: "gallery", label: "Gallery" },
  { key: "social", label: "Social links" },
  { key: "visibility", label: "Visibility" },
];

const DAY_LABELS = {
  monday: "Mon", tuesday: "Tue", wednesday: "Wed", thursday: "Thu",
  friday: "Fri", saturday: "Sat", sunday: "Sun",
};

function Field({ label, error, hint, children }) {
  return (
    <div className="space-y-1.5">
      {label && <Label>{label}</Label>}
      {children}
      {hint && !error && <p className="text-xs text-muted-fg">{hint}</p>}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function SecondaryField({ label, children }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs font-normal text-muted-fg">{label}</Label>
      {children}
    </div>
  );
}

// opening_hours is stored as { monday: "HH:MM-HH:MM", ... } — one uniform
// time range across whichever days are open, same shape/behavior as
// admin's LocationForm.jsx (ported here since that logic isn't exported).
function parseOpeningHours(oh) {
  const openDays = WEEKDAYS.filter((d) => oh?.[d] && String(oh[d]).trim().toLowerCase() !== "closed");
  if (openDays.length === 0) return { days: [...WEEKDAYS], start: "00:00", end: "23:59" };
  const match = String(oh[openDays[0]]).match(/(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})/);
  return { days: openDays, start: match ? match[1] : "00:00", end: match ? match[2] : "23:59" };
}

function parseCoords(raw) {
  const parts = raw.trim().split(/[\s,]+/);
  if (parts.length < 2) return null;
  const lat = parseFloat(parts[0]);
  const lng = parseFloat(parts[1]);
  if (isNaN(lat) || isNaN(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

function coordsToText(coords) {
  if (!coords?.lat) return "";
  return `${coords.lat}, ${coords.lng}`;
}

function toFormDefaults(loc = {}) {
  return {
    name: loc.name ?? "",
    main_category_id: loc.main_category_id ?? loc.main_category?.id ?? "",
    description_nl: loc.description_nl ?? "",
    description_en: loc.description_en ?? "",
    why_selected_intro_nl: loc.why_selected_intro_nl ?? "",
    why_selected_intro_en: loc.why_selected_intro_en ?? "",
    address: loc.address ?? "",
    city_id: loc.city_id ?? loc.city_detail?.id ?? "",
    coordinates: loc.coordinates ?? null,
    website: loc.website ?? "",
    contact_phone: loc.contact?.phone ?? "",
    contact_email: loc.contact?.email ?? "",
    social_instagram: loc.social_links?.instagram ?? "",
    social_facebook: loc.social_links?.facebook ?? "",
    social_tiktok: loc.social_links?.tiktok ?? "",
    active: loc.active ?? true,
  };
}

// Business OS's "Profile" page — partner self-management of their own
// location, editing the same `locations` row admin/locations/[id] manages.
// One react-hook-form instance; a vertical sub-nav switches which section
// is visible (matches the mock's sidebar list, not shadcn Tabs). Special
// dates are the one sub-resource saved independently (separate table/list).
export default function LocationProfileEditor({ locationId, location }) {
  const [section, setSection] = useState("basic");
  const [navOpen, setNavOpen] = useState(false);
  const [formError, setFormError] = useState("");
  const [reviewNotice, setReviewNotice] = useState(false);
  const [imageError, setImageError] = useState("");

  const updateProfile = useUpdateLocationProfile();
  const uploadImage = useUploadProfileImage();
  const deleteImage = useDeleteProfileImage();
  const setCoverImage = useSetCoverImage();
  const { data: mainCategories } = useOfferMainCategories();
  const { data: areas } = useLocationAreas();

  const { data: specialDates, isLoading: specialDatesLoading } = useSpecialDates(locationId);
  const createSpecialDate = useCreateSpecialDate();
  const deleteSpecialDate = useDeleteSpecialDate();

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(profileSchema),
    defaultValues: toFormDefaults(location),
  });

  useEffect(() => {
    // Re-baseline the form whenever the fetched location changes identity
    // (e.g. switching selected location in the sidebar).
    if (location?.id) {
      Object.entries(toFormDefaults(location)).forEach(([k, v]) => setValue(k, v));
      setCoordsText(coordsToText(location.coordinates));
      const parsed = parseOpeningHours(location.opening_hours);
      setOpeningDays(parsed.days);
      setOpeningStart(parsed.start);
      setOpeningEnd(parsed.end);
      setIsAnytime(parsed.start === "00:00" && parsed.end === "23:59");
      setAreaId(location.city_detail?.area?.id ?? "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location?.id]);

  const mainCategoryId = watch("main_category_id");
  const cityId = watch("city_id");
  const coordinates = watch("coordinates");
  const active = watch("active") ?? true;

  // Opening hours — local state, same uniform-range pattern as LocationForm.jsx.
  const initHours = parseOpeningHours(location?.opening_hours);
  const [openingDays, setOpeningDays] = useState(initHours.days);
  const [openingStart, setOpeningStart] = useState(initHours.start);
  const [openingEnd, setOpeningEnd] = useState(initHours.end);
  const [isAnytime, setIsAnytime] = useState(initHours.start === "00:00" && initHours.end === "23:59");
  const toggleOpeningDay = (day) =>
    setOpeningDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]));
  const openingHoursInvalid = !isAnytime && (!openingStart || !openingEnd || openingEnd <= openingStart);

  // Address — area/city cascade + coordinates text + Nominatim search, same as LocationForm.jsx.
  const [areaId, setAreaId] = useState(location?.city_detail?.area?.id ?? "");
  const areaCities = areaId ? (areas ?? []).find((a) => a.id === areaId)?.cities ?? [] : [];
  const [coordsText, setCoordsText] = useState(() => coordsToText(location?.coordinates));
  const [coordsError, setCoordsError] = useState("");
  const [addressQuery, setAddressQuery] = useState(location?.address ?? "");
  const [suggestions, setSuggestions] = useState([]);
  const [suggestionOpen, setSuggestionOpen] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const suggestionsRef = useRef(null);

  useEffect(() => {
    if (!addressQuery.trim()) { setSuggestions([]); return; }
    const timer = setTimeout(async () => {
      setGeocoding(true);
      try {
        // Google Places via the backend (19 Nov 2026), same suggestion shape as before.
        const data = await searchAddresses(addressQuery);
        setSuggestions(data);
        setSuggestionOpen(true);
      } catch {
        setSuggestions([]);
      } finally {
        setGeocoding(false);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [addressQuery]);

  useEffect(() => {
    const handler = (e) => {
      if (suggestionsRef.current && !suggestionsRef.current.contains(e.target)) setSuggestionOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleSuggestionSelect = async (picked) => {
    const item = await resolveAddress(picked); // a Google suggestion gets its coordinates now
    if (!item) return;
    const coords = { lat: parseFloat(item.lat), lng: parseFloat(item.lon) };
    setValue("coordinates", coords, { shouldDirty: true });
    setValue("address", item.display_name, { shouldDirty: true });
    setCoordsText("");
    setCoordsError("");
    setAddressQuery(item.display_name);
    setSuggestionOpen(false);
  };

  const handleCoordsChange = (e) => {
    const raw = e.target.value;
    setCoordsText(raw);
    setCoordsError("");
    if (!raw.trim()) {
      setValue("coordinates", null, { shouldDirty: true });
      return;
    }
    const parsed = parseCoords(raw);
    if (parsed) setValue("coordinates", parsed, { shouldDirty: true });
    else setCoordsError("Paste coordinates in the format: 52.3676, 4.9041");
  };

  const handleMapChange = (coords) => {
    setValue("coordinates", coords, { shouldDirty: true });
    setCoordsText(coordsToText(coords));
  };

  const hasCoords = coordinates?.lat != null && coordinates?.lng != null;

  const onSubmit = async (values) => {
    setFormError("");
    if (openingHoursInvalid) {
      setSection("hours");
      setFormError("Fix the opening hours before saving.");
      return;
    }

    const { contact_phone, contact_email, social_instagram, social_facebook, social_tiktok, ...rest } = values;
    const contact = {};
    if (contact_phone) contact.phone = contact_phone;
    if (contact_email) contact.email = contact_email;

    const social_links = {};
    if (social_instagram) social_links.instagram = social_instagram;
    if (social_facebook) social_links.facebook = social_facebook;
    if (social_tiktok) social_links.tiktok = social_tiktok;

    const opening_hours = {};
    openingDays.forEach((day) => { opening_hours[day] = `${openingStart}-${openingEnd}`; });

    try {
      const saved = await updateProfile.mutateAsync({
        locationId,
        data: { ...rest, contact, social_links, opening_hours },
      });
      setReviewNotice(!!saved?.pending_change_request);
    } catch (err) {
      setFormError(err.data?.error ?? err.message ?? "Failed to save profile.");
    }
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageError("");
    try {
      await uploadImage.mutateAsync({ locationId, file });
    } catch (err) {
      setImageError(err.data?.error ?? err.message ?? "Failed to upload image.");
    }
    e.target.value = "";
  };

  const handleImageDelete = async (url) => {
    setImageError("");
    try {
      await deleteImage.mutateAsync({ locationId, url });
    } catch (err) {
      setImageError(err.data?.error ?? err.message ?? "Failed to delete image.");
    }
  };

  const handleSetCoverImage = async (url) => {
    setImageError("");
    try {
      await setCoverImage.mutateAsync({ locationId, url });
    } catch (err) {
      setImageError(err.data?.error ?? err.message ?? "Failed to set cover image.");
    }
  };

  const [newDate, setNewDate] = useState({ date: "", closed: true, open_time: "", close_time: "", note: "" });
  const handleAddSpecialDate = async () => {
    if (!newDate.date) return;
    await createSpecialDate.mutateAsync({ locationId, data: newDate });
    setNewDate({ date: "", closed: true, open_time: "", close_time: "", note: "" });
  };

  const activeMainCategories = (mainCategories ?? []);

  return (
    <>
      <PageHeader title="Profile" description="Manage public Location information" />

      <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} noValidate className="p-6">
        {/* Section nav trigger — small screens only. The full list below is
            hidden here and shown instead in a left-sliding sheet, since a
            plain always-visible 8-item list pushes the form below the fold
            on narrow viewports. */}
        <button
          type="button"
          onClick={() => setNavOpen(true)}
          className="mb-4 flex w-full cursor-pointer items-center gap-2 rounded-md border border-border bg-surface px-3 py-2 text-sm font-medium text-charcoal lg:hidden"
        >
          <Menu size={16} />
          {SECTIONS.find((s) => s.key === section)?.label}
        </button>

        <Sheet open={navOpen} onOpenChange={setNavOpen}>
          <SheetContent side="left" className="w-64! p-0">
            <SheetTitle className="sr-only">Profile sections</SheetTitle>
            <nav className="space-y-1 p-4 pt-14">
              {SECTIONS.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => { setSection(s.key); setNavOpen(false); }}
                  className={`w-full cursor-pointer rounded-md border px-3 py-2 text-left text-sm font-medium transition-colors ${
                    section === s.key
                      ? "border-gold bg-gold/10 text-gold"
                      : "border-transparent text-muted-fg hover:bg-surface-muted"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </nav>
          </SheetContent>
        </Sheet>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[220px_1fr_320px]">
          {/* Left — section sub-nav, desktop only (mobile uses the sheet above) */}
          <nav className="hidden space-y-1 lg:block">
            {SECTIONS.map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => setSection(s.key)}
                className={`w-full cursor-pointer rounded-md border px-3 py-2 text-left text-sm font-medium transition-colors ${
                  section === s.key
                    ? "border-gold bg-gold/10 text-gold"
                    : "border-transparent text-muted-fg hover:bg-surface-muted"
                }`}
              >
                {s.label}
              </button>
            ))}
          </nav>

          {/* Middle — active section's fields */}
          <div className="space-y-4 rounded-lg border border-border bg-surface p-5">
            {section === "basic" && (
              <>
                <p className="text-base font-semibold text-charcoal">Basic information</p>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Location name *" error={errors.name?.message}>
                    <Input placeholder="Café De Test" {...register("name")} className={errors.name ? "border-destructive" : ""} />
                  </Field>
                  <Field label="Primary category *" error={errors.main_category_id?.message}>
                    <Select value={mainCategoryId ?? ""} onValueChange={(v) => setValue("main_category_id", v, { shouldValidate: true, shouldDirty: true })}>
                      <SelectTrigger className="w-full cursor-pointer">
                        <SelectValue placeholder="Select…" />
                      </SelectTrigger>
                      <SelectContent>
                        {activeMainCategories.map((c) => (
                          <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                </div>

                <div className="space-y-1">
                  <Field label="Short description" error={errors.description_en?.message}>
                    <textarea rows={3} {...register("description_en")} placeholder="Selected coffee, breakfast and lunch in the centre of Haarlem."
                      className="w-full resize-y rounded-md border border-border bg-surface px-3 py-2 text-sm text-charcoal outline-none focus:ring-2 focus:ring-ring/30" />
                  </Field>
                  <SecondaryField label="Short description (Dutch)">
                    <textarea rows={2} {...register("description_nl")} placeholder="Geselecteerde koffie, ontbijt en lunch in het centrum."
                      className="w-full resize-y rounded-md border border-border bg-surface px-3 py-2 text-sm text-charcoal outline-none focus:ring-2 focus:ring-ring/30" />
                  </SecondaryField>
                </div>

                <div className="space-y-1">
                  <Field label="About the business" error={errors.why_selected_intro_en?.message}>
                    <textarea rows={3} {...register("why_selected_intro_en")} placeholder="We focus on quality ingredients, warm service and a place locals want to return to."
                      className="w-full resize-y rounded-md border border-border bg-surface px-3 py-2 text-sm text-charcoal outline-none focus:ring-2 focus:ring-ring/30" />
                  </Field>
                  <SecondaryField label="About the business (Dutch)">
                    <textarea rows={2} {...register("why_selected_intro_nl")} placeholder="We focussen op kwaliteitsingrediënten, warme service…"
                      className="w-full resize-y rounded-md border border-border bg-surface px-3 py-2 text-sm text-charcoal outline-none focus:ring-2 focus:ring-ring/30" />
                  </SecondaryField>
                </div>
              </>
            )}

            {section === "contact" && (
              <>
                <p className="text-base font-semibold text-charcoal">Contact</p>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Contact phone" error={errors.contact_phone?.message}>
                    <Input placeholder="+31 20 123 4567" {...register("contact_phone")} />
                  </Field>
                  <Field label="Contact email" error={errors.contact_email?.message}>
                    <Input type="email" placeholder="hello@example.com" {...register("contact_email")} />
                  </Field>
                </div>
                <Field label="Website" error={errors.website?.message}>
                  <Input placeholder="https://example.com" {...register("website")} />
                </Field>
              </>
            )}

            {section === "address" && (
              <>
                <p className="text-base font-semibold text-charcoal">Address</p>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Area">
                    <Select value={areaId ?? ""} onValueChange={(v) => { setAreaId(v); setValue("city_id", "", { shouldDirty: true }); }}>
                      <SelectTrigger className="w-full cursor-pointer">
                        <SelectValue placeholder="Select an area…" />
                      </SelectTrigger>
                      <SelectContent>
                        {(areas ?? []).map((a) => (
                          <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field label="City" error={errors.city_id?.message}>
                    <Select value={cityId ?? ""} onValueChange={(v) => setValue("city_id", v, { shouldValidate: true, shouldDirty: true })} disabled={!areaId}>
                      <SelectTrigger className="w-full cursor-pointer">
                        <SelectValue placeholder={areaId ? "Select a city…" : "Select an area first"} />
                      </SelectTrigger>
                      <SelectContent>
                        {areaCities.map((c) => (
                          <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                </div>

                <div className="space-y-1.5" ref={suggestionsRef}>
                  <Label>Search address <span className="font-normal text-muted-fg">(optional)</span></Label>
                  <div className="relative">
                    <Input
                      placeholder="Start typing an address…"
                      value={addressQuery}
                      onChange={(e) => { setAddressQuery(e.target.value); setSuggestionOpen(true); }}
                      onFocus={() => suggestions.length > 0 && setSuggestionOpen(true)}
                      autoComplete="off"
                    />
                    {geocoding && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-fg">Searching…</span>}
                    {suggestionOpen && suggestions.length > 0 && (
                      <ul className="absolute z-50 mt-1 w-full rounded-md border border-border bg-surface shadow-md">
                        {suggestions.map((item) => (
                          <li key={item.place_id}>
                            <button type="button" className="w-full cursor-pointer px-3 py-2 text-left text-sm text-charcoal hover:bg-surface-muted" onClick={() => handleSuggestionSelect(item)}>
                              {item.display_name}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                <Field label="Coordinates" hint="Paste from Google Maps: 52.3676, 4.9041" error={coordsError}>
                  <Input placeholder="52.3676, 4.9041" value={coordsText} onChange={handleCoordsChange} className="font-mono text-xs" />
                </Field>

                {hasCoords && (
                  <div className="space-y-1.5">
                    <Label>Map preview <span className="font-normal text-muted-fg">(drag the pin to fine-tune)</span></Label>
                    <LocationMapPicker value={coordinates} onChange={handleMapChange} />
                  </div>
                )}
              </>
            )}

            {section === "hours" && (
              <>
                <p className="text-base font-semibold text-charcoal">Opening hours</p>
                {location?.weekly_hours && <p className="text-xs text-muted-fg">These hours were set per day by the business. Saving here does not change them.</p>}
                <div className="space-y-1.5">
                  <Label>Opening days</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {WEEKDAYS.map((day) => (
                      <button key={day} type="button" onClick={() => toggleOpeningDay(day)}
                        className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                          openingDays.includes(day) ? "border-gold bg-gold/15 text-gold" : "border-border bg-surface text-muted-fg hover:bg-surface-muted"
                        }`}>
                        {DAY_LABELS[day]}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <Label className="text-sm font-normal">Anytime (24 hours)</Label>
                  <Switch checked={isAnytime} onCheckedChange={(v) => { setIsAnytime(v); if (v) { setOpeningStart("00:00"); setOpeningEnd("23:59"); } }} className="cursor-pointer" />
                </div>

                {!isAnytime && (
                  <div className="grid grid-cols-2 gap-4">
                    <Field label="From (time)">
                      <Input type="time" value={openingStart} onChange={(e) => {
                        const value = e.target.value;
                        setOpeningStart(value);
                        if (value && openingEnd && openingEnd <= value) setOpeningEnd("");
                      }} />
                    </Field>
                    <Field label="To (time)" error={openingStart && openingEnd && openingEnd <= openingStart ? "Must be later than From" : undefined}>
                      <Input type="time" value={openingEnd} min={openingStart || undefined} disabled={!openingStart} onChange={(e) => setOpeningEnd(e.target.value)} />
                    </Field>
                  </div>
                )}
              </>
            )}

            {section === "specialDates" && (
              <>
                <p className="text-base font-semibold text-charcoal">Special dates</p>
                <p className="text-xs text-muted-fg">Closures or adjusted hours for specific dates, e.g. holidays.</p>

                <div className="space-y-2 rounded-md border border-border bg-surface-muted p-3">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <Input type="date" value={newDate.date} onChange={(e) => setNewDate((d) => ({ ...d, date: e.target.value }))} />
                    <Input placeholder="Note (e.g. Christmas Day)" value={newDate.note} onChange={(e) => setNewDate((d) => ({ ...d, note: e.target.value }))} />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <Label className="text-sm font-normal">Closed all day</Label>
                    <Switch checked={newDate.closed} onCheckedChange={(v) => setNewDate((d) => ({ ...d, closed: v }))} className="cursor-pointer" />
                  </div>
                  {!newDate.closed && (
                    <div className="grid grid-cols-2 gap-2">
                      <Input type="time" value={newDate.open_time} onChange={(e) => setNewDate((d) => ({ ...d, open_time: e.target.value }))} />
                      <Input type="time" value={newDate.close_time} onChange={(e) => setNewDate((d) => ({ ...d, close_time: e.target.value }))} />
                    </div>
                  )}
                  <Button type="button" size="sm" variant="outline" className="cursor-pointer" disabled={!newDate.date || createSpecialDate.isPending} onClick={handleAddSpecialDate}>
                    <Plus size={13} /> Add date
                  </Button>
                </div>

                {specialDatesLoading ? (
                  <Loader2 className="animate-spin text-muted-fg" size={18} />
                ) : !specialDates?.length ? (
                  <p className="text-xs italic text-muted-fg">No special dates yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {specialDates.map((d) => (
                      <div key={d.id} className="flex items-center justify-between rounded-md border border-border bg-surface-muted px-3 py-2 text-sm">
                        <div>
                          <span className="font-medium text-charcoal">{d.date}</span>{" "}
                          <span className="text-muted-fg">
                            {d.closed ? "Closed" : `${d.open_time ?? "—"}–${d.close_time ?? "—"}`}
                            {d.note ? ` · ${d.note}` : ""}
                          </span>
                        </div>
                        <button type="button" className="cursor-pointer rounded p-1 text-muted-fg hover:text-destructive"
                          onClick={() => deleteSpecialDate.mutate({ locationId, dateId: d.id })}>
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {section === "gallery" && (
              <>
                <div className="flex items-center justify-between">
                  <p className="text-base font-semibold text-charcoal">Gallery</p>
                  <label className="cursor-pointer">
                    <input type="file" accept="image/jpeg,image/jpg,image/png,image/webp" className="hidden" onChange={handleImageUpload} />
                    <span className={`inline-flex items-center gap-1.5 rounded-4xl bg-gold px-3 py-1.5 text-sm font-medium text-black hover:bg-gold-hover transition-colors ${uploadImage.isPending ? "pointer-events-none opacity-60" : ""}`}>
                      {uploadImage.isPending ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                      {uploadImage.isPending ? "Uploading" : "Upload image"}
                    </span>
                  </label>
                </div>
                {imageError && <p className="text-xs text-destructive">{imageError}</p>}
                {!location?.images?.length ? (
                  <p className="py-6 text-center text-sm text-muted-fg">No images yet.</p>
                ) : (
                  <>
                    <p className="text-xs text-muted-fg">
                      The starred image is used as the Public profile preview&apos;s cover photo.
                    </p>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {location.images.map((url, i) => {
                        const isCover = i === 0;
                        return (
                          <div key={url} className="group relative aspect-video overflow-hidden rounded-lg border border-border bg-surface-muted">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={url} alt="" className="h-full w-full object-cover" />
                            {isCover && (
                              <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-full bg-gold/90 px-2 py-0.5 text-[10px] font-semibold text-black">
                                <Star size={10} fill="currentColor" /> Cover
                              </span>
                            )}
                            {(() => {
                              const settingThis = setCoverImage.isPending && setCoverImage.variables?.url === url;
                              const deletingThis = deleteImage.isPending && deleteImage.variables?.url === url;
                              const busy = settingThis || deletingThis;
                              return (
                                <div className={`absolute right-1.5 top-1.5 flex gap-1 transition-opacity ${busy ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}>
                                  {!isCover && (
                                    <button
                                      type="button"
                                      title="Set as cover"
                                      onClick={() => handleSetCoverImage(url)}
                                      disabled={setCoverImage.isPending || deleteImage.isPending}
                                      className="cursor-pointer rounded-full bg-black/60 p-1 text-white hover:bg-black/80 disabled:cursor-not-allowed"
                                    >
                                      {settingThis ? <Loader2 size={12} className="animate-spin" /> : <Star size={12} />}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    title="Delete image"
                                    onClick={() => handleImageDelete(url)}
                                    disabled={setCoverImage.isPending || deleteImage.isPending}
                                    className="cursor-pointer rounded-full bg-black/60 p-1 text-white hover:bg-black/80 disabled:cursor-not-allowed"
                                  >
                                    {deletingThis ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
                                  </button>
                                </div>
                              );
                            })()}
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </>
            )}

            {section === "social" && (
              <>
                <p className="text-base font-semibold text-charcoal">Social links</p>
                <Field label="Instagram" error={errors.social_instagram?.message}>
                  <Input placeholder="https://instagram.com/yourvenue" {...register("social_instagram")} />
                </Field>
                <Field label="Facebook" error={errors.social_facebook?.message}>
                  <Input placeholder="https://facebook.com/yourvenue" {...register("social_facebook")} />
                </Field>
                <Field label="TikTok" error={errors.social_tiktok?.message}>
                  <Input placeholder="https://tiktok.com/@yourvenue" {...register("social_tiktok")} />
                </Field>
              </>
            )}

            {section === "visibility" && (
              <>
                <p className="text-base font-semibold text-charcoal">Visibility</p>
                <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface-muted px-3 py-2">
                  <div>
                    <Label className="text-sm font-normal">Location is publicly visible</Label>
                    <p className="text-xs text-muted-fg">Turning this off hides the location everywhere it&apos;s normally shown.</p>
                  </div>
                  <Switch checked={active} onCheckedChange={(v) => setValue("active", v, { shouldDirty: true })} className="cursor-pointer" />
                </div>
              </>
            )}

            {reviewNotice && (
              <p role="status" className="rounded-md border border-border bg-surface-muted px-3 py-2 text-sm text-charcoal">
                Saved and waiting for review. This form and your public page keep showing the approved details until the change is accepted.
              </p>
            )}
            {formError && (
              <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{formError}</p>
            )}
          </div>

          {/* Right — live preview */}
          <div className="space-y-4">
            <LocationPreviewCard
              image={location?.images?.[0]}
              name={watch("name")}
              category={activeMainCategories.find((c) => c.id === mainCategoryId)?.name}
              city={(areas ?? []).flatMap((a) => a.cities).find((c) => c.id === cityId)?.name}
              description={watch("description_en")}
              active={active}
            />
            <Button type="submit" form={FORM_ID} disabled={updateProfile.isPending} className="w-full cursor-pointer bg-gold text-black hover:bg-gold-hover">
              {updateProfile.isPending ? <Loader2 size={14} className="animate-spin" /> : "Save changes"}
            </Button>
          </div>
        </div>
      </form>
    </>
  );
}
