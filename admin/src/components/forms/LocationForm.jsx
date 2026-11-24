"use client";

import { searchAddresses, resolveAddress } from "@/lib/googleAddressSearch";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { locationSchema, WEEKDAYS } from "@/lib/validations/location";
import { usePartners } from "@/hooks/usePartners";
import { useCategoryLabels } from "@/hooks/useCategoryLabels";
import { useMainCategories } from "@/hooks/useMainCategories";
import { useAreas } from "@/hooks/useAreas";
import { useCities } from "@/hooks/useCities";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import StarRatingInput from "@/components/ui/StarRatingInput";
import SelectAllToggle from "@/components/admin/SelectAllToggle";
import { Info } from "lucide-react";

const LocationMapPicker = dynamic(() => import("./LocationMapPicker"), {
  ssr: false,
  loading: () => <div className="h-64 animate-pulse rounded-md border border-border bg-surface-muted" />,
});

function toSlug(name) {
  return name
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");
}

// Parse "lat, lng" or "lat lng" pasted from Google Maps.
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

const DAY_LABELS = {
  monday: "Mon", tuesday: "Tue", wednesday: "Wed", thursday: "Thu",
  friday: "Fri", saturday: "Sat", sunday: "Sun",
};

// opening_hours is stored as { monday: "HH:MM-HH:MM", ... } with a day key omitted/empty
// meaning closed. The admin only offers one uniform time range across the selected days —
// parse the first configured day's range back out for editing an existing location.
function parseOpeningHours(oh) {
  const openDays = WEEKDAYS.filter((d) => oh?.[d] && String(oh[d]).trim().toLowerCase() !== "closed");
  if (openDays.length === 0) return { days: [...WEEKDAYS], start: "00:00", end: "23:59" };
  const match = String(oh[openDays[0]]).match(/(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})/);
  return {
    days: openDays,
    start: match ? match[1] : "00:00",
    end: match ? match[2] : "23:59",
  };
}

function Field({ label, error, children }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

const FIELD_LABELS = {
  name: "Name",
  main_category_id: "Main Category",
  primary_label_id: "Primary Category Label",
  description_nl: "Description (NL)",
  description_en: "Description (EN)",
  city_id: "City",
  website: "Website",
  contact_phone: "Contact phone",
  contact_email: "Contact email",
  rating_count: "Rating count",
  order_link: "Order link",
  book_link: "Book link",
};

export default function LocationForm({ id, defaultValues, onSubmit, error }) {
  const { register, handleSubmit, watch, setValue, setFocus, control, formState: { errors } } = useForm({
    resolver: zodResolver(locationSchema),
    defaultValues: {
      ...(defaultValues ?? {}),
      main_category_id: defaultValues?.main_category_id ?? "",
      primary_label_id: defaultValues?.primary_label_id ?? "",
      secondary_label_ids: defaultValues?.secondary_label_ids ?? [],
      city_id: defaultValues?.city_id ?? "",
      contact_phone: defaultValues?.contact?.phone ?? "",
      contact_email: defaultValues?.contact?.email ?? "",
      rating: defaultValues?.rating ?? 0,
      rating_count: defaultValues?.rating_count ?? 0,
      order_link: defaultValues?.order_link ?? "",
      // order_active/book_active default to `true` at the DB level even when no
      // link is set — only trust a stored "active" value when a link exists,
      // otherwise the form loads in a state that fails the "link required while
      // active" validation before the admin has touched anything.
      order_active: defaultValues?.order_link ? (defaultValues?.order_active ?? true) : false,
      book_link: defaultValues?.book_link ?? "",
      book_active: defaultValues?.book_link ? (defaultValues?.book_active ?? true) : false,
      pickup_available: defaultValues?.pickup_available ?? false,
      delivery_available: defaultValues?.delivery_available ?? false,
      dine_in_available: defaultValues?.dine_in_available ?? false,
    },
  });

  const { data: partners } = usePartners();
  const { data: allLabels = [] } = useCategoryLabels();
  const { data: allMainCategories = [] } = useMainCategories();
  const { data: allAreas = [] } = useAreas();
  const { data: allCities = [] } = useCities();

  const name             = watch("name");
  const slug             = watch("slug");
  const partnerId        = watch("partner_id");
  const mainCategoryId   = watch("main_category_id");
  const primaryLabelId   = watch("primary_label_id");
  const secondaryLabelIds = watch("secondary_label_ids") ?? [];
  const cityId           = watch("city_id");
  const coordinates      = watch("coordinates");
  const orderActive      = watch("order_active") ?? true;
  const bookActive       = watch("book_active") ?? true;
  const pickupAvailable  = watch("pickup_available") ?? false;
  const deliveryAvailable = watch("delivery_available") ?? false;
  const dineInAvailable  = watch("dine_in_available") ?? false;

  // Only offer active main categories/subcategories/areas/cities for new selections —
  // an already-assigned inactive item on an existing location is left alone (not hidden).
  const activeMainCategories = allMainCategories.filter((c) => c.is_active);
  const activeAreas          = allAreas.filter((a) => a.is_active);

  // Labels filtered to the selected main category
  const groupLabels = mainCategoryId
    ? allLabels.filter((l) => l.main_category_id === mainCategoryId && l.is_active)
    : [];

  // Area is derived from the selected city (locations link to a city, not an area
  // directly) — default it from the existing location's city on first render.
  const [areaId, setAreaId] = useState(() => defaultValues?.city_detail?.area?.id ?? "");
  const areaCities = areaId
    ? allCities.filter((c) => c.area_id === areaId && c.is_active)
    : [];

  const slugTouched = useRef(!!defaultValues?.slug);

  // Raw text shown in the coordinates input — kept in sync with the form value.
  const [coordsText, setCoordsText]   = useState(() => coordsToText(defaultValues?.coordinates));
  const [coordsError, setCoordsError] = useState("");

  // Opening days/hours — one uniform time range applied to whichever days are selected.
  const initOpeningHours = parseOpeningHours(defaultValues?.opening_hours);
  const [openingDays, setOpeningDays]   = useState(initOpeningHours.days);
  const [openingStart, setOpeningStart] = useState(initOpeningHours.start);
  const [openingEnd, setOpeningEnd]     = useState(initOpeningHours.end);
  const [isAnytime, setIsAnytime]       = useState(initOpeningHours.start === "00:00" && initOpeningHours.end === "23:59");

  const toggleOpeningDay = (day) => {
    setOpeningDays((prev) => prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]);
  };

  // Address search / geocode
  const [addressQuery, setAddressQuery]       = useState(defaultValues?.address ?? "");
  const [suggestions, setSuggestions]         = useState([]);
  const [suggestionOpen, setSuggestionOpen]   = useState(false);
  const [geocoding, setGeocoding]             = useState(false);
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

  // Close dropdown when clicking outside.
  useEffect(() => {
    const handler = (e) => {
      if (suggestionsRef.current && !suggestionsRef.current.contains(e.target)) {
        setSuggestionOpen(false);
      }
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
    // Using address search clears the manual coords input.
    setCoordsText("");
    setCoordsError("");
    setAddressQuery(item.display_name);
    setSuggestionOpen(false);
  };

  useEffect(() => {
    if (!slugTouched.current) {
      setValue("slug", toSlug(name ?? ""), { shouldValidate: false });
    }
  }, [name, setValue]);

  const handleSlugChange = (e) => {
    slugTouched.current = true;
    setValue("slug", e.target.value, { shouldValidate: true });
  };

  const handleCoordsChange = (e) => {
    const raw = e.target.value;
    setCoordsText(raw);
    setCoordsError("");
    // Using manual coords clears the address search and any saved geocoded address.
    setAddressQuery("");
    setSuggestions([]);
    setValue("address", null, { shouldDirty: true });
    setSuggestionOpen(false);
    if (!raw.trim()) {
      setValue("coordinates", null, { shouldDirty: true });
      return;
    }
    const parsed = parseCoords(raw);
    if (parsed) {
      setValue("coordinates", parsed, { shouldDirty: true });
    } else {
      setCoordsError("Paste coordinates in the format: 52.3676, 4.9041");
    }
  };

  // When the pin is dragged on the map, sync text input.
  const handleMapChange = (coords) => {
    setValue("coordinates", coords, { shouldDirty: true });
    setCoordsText(coordsToText(coords));
  };

  const hasCoords = coordinates?.lat != null && coordinates?.lng != null;

  const openingHoursError = isAnytime
    ? null
    : !openingStart
      ? "Opening time is required"
      : !openingEnd
        ? "Closing time is required"
        : openingEnd <= openingStart
          ? "Closing time must be later than opening time"
          : null;
  const openingHoursInvalid = !!openingHoursError;

  // Tracks whether the admin has attempted a submit yet — gates the error
  // summary/opening-hours messages so they don't show before any interaction.
  const [attemptedSubmit, setAttemptedSubmit] = useState(false);
  const openingHoursRef = useRef(null);

  // Combined list of everything blocking submission, shown as a summary so a
  // validation failure never goes unnoticed inside the scrollable dialog body.
  const errorSummary = attemptedSubmit
    ? [
        ...Object.entries(errors)
          .filter(([, e]) => e?.message)
          .map(([field, e]) => `${FIELD_LABELS[field] ?? field}: ${e.message}`),
        ...(openingHoursError ? [`Opening hours: ${openingHoursError}`] : []),
      ]
    : [];

  const onInvalid = (formErrors) => {
    setAttemptedSubmit(true);
    const firstField = Object.keys(formErrors)[0];
    if (firstField) setFocus(firstField);
  };

  const handleFormSubmit = (values) => {
    setAttemptedSubmit(true);
    if (openingHoursInvalid) {
      openingHoursRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    const { contact_phone, contact_email, ...rest } = values;
    const contact = {};
    if (contact_phone) contact.phone = contact_phone;
    if (contact_email) contact.email = contact_email;

    const opening_hours = {};
    openingDays.forEach((day) => {
      opening_hours[day] = `${openingStart}-${openingEnd}`;
    });

    onSubmit({
      ...rest,
      secondary_label_ids: rest.secondary_label_ids ?? [],
      contact: Object.keys(contact).length ? contact : null,
      opening_hours,
    });
  };

  const toggleSecondaryLabel = (labelId) => {
    const current = secondaryLabelIds ?? [];
    const next = current.includes(labelId)
      ? current.filter((id) => id !== labelId)
      : [...current, labelId];
    setValue("secondary_label_ids", next, { shouldDirty: true });
  };

  const secondaryOptionIds = groupLabels.filter((l) => l.id !== primaryLabelId).map((l) => l.id);
  const allSecondaryOn = secondaryOptionIds.length > 0 && secondaryOptionIds.every((id) => secondaryLabelIds.includes(id));
  const setAllSecondaryLabels = (on) => {
    const others = secondaryLabelIds.filter((id) => !secondaryOptionIds.includes(id));
    setValue("secondary_label_ids", on ? [...others, ...secondaryOptionIds] : others, { shouldDirty: true });
  };

  return (
    <form id={id} onSubmit={handleSubmit(handleFormSubmit, onInvalid)} noValidate className="space-y-4">
      {errorSummary.length > 0 && (
        <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          <p className="font-medium">Please fix the following before saving:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {errorSummary.map((msg) => <li key={msg}>{msg}</li>)}
          </ul>
        </div>
      )}

      <Field label="Name" error={errors.name?.message}>
        <Input placeholder="Café De Hoek" {...register("name")} className={errors.name ? "border-destructive" : ""} />
      </Field>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Main Category" error={errors.main_category_id?.message}>
          <Select
            value={mainCategoryId ?? ""}
            onValueChange={(v) => {
              setValue("main_category_id", v, { shouldValidate: true, shouldDirty: true });
              setValue("primary_label_id", "", { shouldDirty: true });
              setValue("secondary_label_ids", [], { shouldDirty: true });
            }}
          >
            <SelectTrigger className={`cursor-pointer${errors.main_category_id ? " border-destructive" : ""}`}>
              <SelectValue placeholder="Select a main category…" />
            </SelectTrigger>
            <SelectContent>
              {activeMainCategories.map((c) => (
                <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field label="Primary Category Label" error={errors.primary_label_id?.message}>
          <Select
            value={primaryLabelId ?? ""}
            onValueChange={(v) => setValue("primary_label_id", v, { shouldValidate: true, shouldDirty: true })}
            disabled={!mainCategoryId}
          >
            <SelectTrigger className={`cursor-pointer${errors.primary_label_id ? " border-destructive" : ""}`}>
              <SelectValue placeholder={mainCategoryId ? "Select a label…" : "Select a main category first"} />
            </SelectTrigger>
            <SelectContent>
              {groupLabels.map((l) => (
                <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>

      {groupLabels.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <Label>Secondary Labels <span className="text-muted-fg font-normal">(optional)</span></Label>
            <SelectAllToggle allSelected={allSecondaryOn} onChange={setAllSecondaryLabels} />
          </div>
          <div className="flex flex-wrap gap-2">
            {groupLabels
              .filter((l) => l.id !== primaryLabelId)
              .map((l) => {
                const selected = secondaryLabelIds.includes(l.id);
                return (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => toggleSecondaryLabel(l.id)}
                    className={`rounded-full border px-3 py-1 text-xs transition-colors cursor-pointer ${
                      selected
                        ? "border-gold bg-gold/10 text-charcoal font-medium"
                        : "border-border bg-surface text-muted-fg hover:border-gold/50 hover:text-charcoal"
                    }`}
                  >
                    {l.name}
                  </button>
                );
              })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Area">
          <Select
            value={areaId ?? ""}
            onValueChange={(v) => {
              setAreaId(v);
              setValue("city_id", "", { shouldDirty: true });
            }}
          >
            <SelectTrigger className="cursor-pointer">
              <SelectValue placeholder="Select an area…" />
            </SelectTrigger>
            <SelectContent>
              {activeAreas.map((a) => (
                <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field label="City" error={errors.city_id?.message}>
          <Select
            value={cityId ?? ""}
            onValueChange={(v) => setValue("city_id", v, { shouldValidate: true, shouldDirty: true })}
            disabled={!areaId}
          >
            <SelectTrigger className={`cursor-pointer${errors.city_id ? " border-destructive" : ""}`}>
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

      <Field label="Postcode">
        <Input placeholder="e.g. 1012 AB" {...register("postcode")} />
        <p className="text-xs text-muted-fg">
          Used to check eligibility for postcode-based delivery areas (Admin → Delivery Areas) — optional.
        </p>
      </Field>

      <div className="space-y-1.5" ref={suggestionsRef}>
        <Label>Search address <span className="text-muted-fg font-normal">(optional)</span></Label>
        <div className="relative">
          <Input
            placeholder="Start typing an address…"
            value={addressQuery}
            onChange={(e) => { setAddressQuery(e.target.value); setSuggestionOpen(true); }}
            onFocus={() => suggestions.length > 0 && setSuggestionOpen(true)}
            autoComplete="off"
          />
          {geocoding && (
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-fg">Searching…</span>
          )}
          {suggestionOpen && suggestions.length > 0 && (
            <ul className="absolute z-50 mt-1 w-full rounded-md border border-border bg-surface shadow-md">
              {suggestions.map((item) => (
                <li key={item.place_id}>
                  <button
                    type="button"
                    className="w-full cursor-pointer px-3 py-2 text-left text-sm text-charcoal hover:bg-surface-muted"
                    onClick={() => handleSuggestionSelect(item)}
                  >
                    {item.display_name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5">
          <Label>Coordinates <span className="text-muted-fg font-normal">(optional)</span></Label>
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Info size={13} className="text-muted-fg cursor-default shrink-0" />
              </TooltipTrigger>
              <TooltipContent side="right" className="max-w-56 leading-relaxed">
                Open Google Maps, find the location, right-click on the exact spot, then click the coordinates at the top of the menu — they copy automatically.
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>
        <Input
          placeholder="52.3676, 4.9041"
          value={coordsText}
          onChange={handleCoordsChange}
          className={coordsError ? "border-destructive font-mono text-xs" : "font-mono text-xs"}
        />
        {coordsError && <p className="text-xs text-destructive">{coordsError}</p>}
      </div>

      {hasCoords && (
        <div className="space-y-1.5">
          <Label>Map preview <span className="text-muted-fg font-normal">(drag the pin to fine-tune)</span></Label>
          <LocationMapPicker
            value={coordinates}
            onChange={handleMapChange}
          />
        </div>
      )}

      <Field label="Description (NL)" error={errors.description_nl?.message}>
        <textarea rows={3} placeholder="Een gezellig café…" {...register("description_nl")}
          className={`w-full resize-y rounded-md border px-3 py-2 text-sm text-charcoal outline-none focus:ring-2 focus:ring-ring/30 bg-surface ${errors.description_nl ? "border-destructive" : "border-border"}`} />
      </Field>

      <Field label="Description (EN)" error={errors.description_en?.message}>
        <textarea rows={3} placeholder="A cosy café…" {...register("description_en")}
          className={`w-full resize-y rounded-md border px-3 py-2 text-sm text-charcoal outline-none focus:ring-2 focus:ring-ring/30 bg-surface ${errors.description_en ? "border-destructive" : "border-border"}`} />
      </Field>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Website" error={errors.website?.message}>
          <Input placeholder="https://example.com" {...register("website")} />
        </Field>
        <Field label="Slug" error={errors.slug?.message}>
          <Input
            placeholder="cafe-de-hoek"
            value={slug ?? ""}
            onChange={handleSlugChange}
            className="font-mono text-xs"
          />
        </Field>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Contact phone" error={errors.contact_phone?.message}>
          <Input placeholder="+31 20 123 4567" {...register("contact_phone")} />
        </Field>
        <Field label="Contact email" error={errors.contact_email?.message}>
          <Input placeholder="hello@example.com" type="email" {...register("contact_email")} />
        </Field>
      </div>

      <div ref={openingHoursRef} className={`space-y-3 rounded-lg border bg-surface p-4 ${attemptedSubmit && openingHoursInvalid ? "border-destructive" : "border-border"}`}>
        <p className="text-xs font-semibold uppercase tracking-wide text-charcoal">Opening hours</p>
        {defaultValues?.weekly_hours && <p className="text-xs text-muted-fg">These hours were set per day by the business. Saving here does not change them.</p>}

        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <Label>Opening days</Label>
            <SelectAllToggle
              allSelected={WEEKDAYS.every((day) => openingDays.includes(day))}
              onChange={(on) => setOpeningDays(on ? [...WEEKDAYS] : [])}
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {WEEKDAYS.map((day) => (
              <button
                key={day}
                type="button"
                onClick={() => toggleOpeningDay(day)}
                className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                  openingDays.includes(day)
                    ? "border-gold bg-gold/15 text-gold"
                    : "border-border bg-surface text-muted-fg hover:bg-surface-muted"
                }`}
              >
                {DAY_LABELS[day]}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <Label className="text-sm font-normal">Anytime (24 hours)</Label>
          <Switch
            checked={isAnytime}
            onCheckedChange={(v) => {
              setIsAnytime(v);
              if (v) { setOpeningStart("00:00"); setOpeningEnd("23:59"); }
            }}
            className="cursor-pointer"
          />
        </div>

        {!isAnytime && (
          <div className="grid grid-cols-2 gap-4">
            <Field label="From (time)" error={attemptedSubmit && !openingStart ? "Opening time is required" : undefined}>
              <Input
                type="time"
                value={openingStart}
                onChange={(e) => {
                  const value = e.target.value;
                  setOpeningStart(value);
                  // Keep "To" valid relative to the new "From".
                  if (value && openingEnd && openingEnd <= value) {
                    setOpeningEnd("");
                  }
                }}
              />
            </Field>
            <Field
              label="To (time)"
              error={
                openingStart && openingEnd && openingEnd <= openingStart
                  ? "Must be later than From"
                  : attemptedSubmit && openingStart && !openingEnd
                    ? "Closing time is required"
                    : undefined
              }
            >
              <Input
                type="time"
                value={openingEnd}
                min={openingStart || undefined}
                disabled={!openingStart}
                onChange={(e) => setOpeningEnd(e.target.value)}
              />
            </Field>
          </div>
        )}
      </div>

      <Field label="Partner (vendor)" error={errors.partner_id?.message}>
        <Select
          value={partnerId ? partnerId : "none"}
          onValueChange={(v) => setValue("partner_id", v === "none" ? "" : v, { shouldDirty: true })}
        >
          <SelectTrigger className="cursor-pointer"><SelectValue placeholder="No vendor linked" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="none">— No vendor —</SelectItem>
            {(partners ?? []).map((p) => (
              <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <div className="space-y-3 rounded-lg border border-border bg-surface p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-charcoal">Order &amp; Booking channels</p>
        <p className="text-xs text-muted-fg">
          General vendor channels shown on the location page. A benefit's action type decides
          whether it points customers to one of these.
        </p>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Order link" error={errors.order_link?.message}>
            <Input placeholder="https://order.example.com" {...register("order_link")} />
          </Field>
          <div className="flex items-center justify-between gap-2 pt-6">
            <Label className="text-sm font-normal">Order active</Label>
            <Switch
              checked={orderActive}
              onCheckedChange={(v) => setValue("order_active", v, { shouldDirty: true })}
              className="cursor-pointer"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Book link" error={errors.book_link?.message}>
            <Input placeholder="https://book.example.com" {...register("book_link")} />
          </Field>
          <div className="flex items-center justify-between gap-2 pt-6">
            <Label className="text-sm font-normal">Book active</Label>
            <Switch
              checked={bookActive}
              onCheckedChange={(v) => setValue("book_active", v, { shouldDirty: true })}
              className="cursor-pointer"
            />
          </div>
        </div>
      </div>

      <div className="space-y-3 rounded-lg border border-border bg-surface p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-charcoal">Fulfilment</p>
        <p className="text-xs text-muted-fg">
          Whether this location offers dine-in, pickup, or delivery at all. Individual benefits
          still decide their own fulfilment availability on the deal itself.
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface-muted px-3 py-2">
            <Label className="text-sm font-normal">Dine-in available</Label>
            <Switch
              checked={dineInAvailable}
              onCheckedChange={(v) => setValue("dine_in_available", v, { shouldDirty: true })}
              className="cursor-pointer"
            />
          </div>
          <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface-muted px-3 py-2">
            <Label className="text-sm font-normal">Pickup available</Label>
            <Switch
              checked={pickupAvailable}
              onCheckedChange={(v) => setValue("pickup_available", v, { shouldDirty: true })}
              className="cursor-pointer"
            />
          </div>
          <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface-muted px-3 py-2">
            <Label className="text-sm font-normal">Delivery available</Label>
            <Switch
              checked={deliveryAvailable}
              onCheckedChange={(v) => setValue("delivery_available", v, { shouldDirty: true })}
              className="cursor-pointer"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Rating <span className="text-muted-fg font-normal">(optional)</span></Label>
          <Controller
            name="rating"
            control={control}
            render={({ field }) => (
              <StarRatingInput value={field.value ?? 0} onChange={field.onChange} />
            )}
          />
        </div>
        <Field label="Rating count" error={errors.rating_count?.message}>
          <Input
            type="number"
            min={0}
            placeholder="0"
            {...register("rating_count", { valueAsNumber: true })}
            className={errors.rating_count ? "border-destructive" : ""}
          />
        </Field>
      </div>

      {error && (
        <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
