"use client";

/**
 * GiveBusinessEditForm — direct user request ("it should show all info and
 * admin be able to edit any") for the LocalGifts business detail view
 * (`GiveBusinessDetail.jsx`). A purpose-built, LG-shaped edit form — NOT
 * `LocationForm.jsx` (that form's main-category/labels/order-book/
 * fulfilment/"why selected" fields are all genuinely LocalChoice-only
 * concepts, exactly what this whole track exists to stop showing for an LG
 * business). Writes through the SAME real `PUT /api/admin/locations/:id`
 * endpoint LocationForm itself uses (`useUpdateLocation`) — one real update
 * path, not a second one — just with a field set scoped to what's actually
 * meaningful for a LocalGifts business (the same columns the business's
 * own self-service profile page reads/writes: name, category, bilingual
 * description, website, contact, opening hours).
 *
 * Address text + coordinates are deliberately NOT in this form — they stay
 * on the dedicated "Correct address / re-geocode" map picker
 * (`GiveReGeocodePicker`) already in `GiveBusinessDetail.jsx`, which keeps
 * the address text and the resolved coordinates atomic (see that
 * component's own reasoning) rather than letting a plain text edit here
 * silently desync them.
 */
import { useState } from "react";
import { WEEKDAYS } from "@/lib/validations/location";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import SelectAllToggle from "@/components/admin/SelectAllToggle";

const DAY_LABELS = {
  monday: "Mon", tuesday: "Tue", wednesday: "Wed", thursday: "Thu",
  friday: "Fri", saturday: "Sat", sunday: "Sun",
};

function parseOpeningHours(oh) {
  const openDays = WEEKDAYS.filter((d) => oh?.[d] && String(oh[d]).trim().toLowerCase() !== "closed");
  if (openDays.length === 0) return { days: [], start: "09:00", end: "17:00" };
  const match = String(oh[openDays[0]]).match(/(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})/);
  return { days: openDays, start: match ? match[1] : "09:00", end: match ? match[2] : "17:00" };
}

function Field({ label, children }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

/**
 * @param {{ id: string, business: object, onSubmit: (data: object) => void }} props
 */
export default function GiveBusinessEditForm({ id, business, onSubmit }) {
  const [name, setName] = useState(business.name ?? "");
  const [category, setCategory] = useState(business.category ?? "");
  const [descriptionNl, setDescriptionNl] = useState(business.description_nl ?? "");
  const [descriptionEn, setDescriptionEn] = useState(business.description_en ?? "");
  const [website, setWebsite] = useState(business.website ?? "");
  const [phone, setPhone] = useState(business.contact?.phone ?? "");
  const [email, setEmail] = useState(business.contact?.email ?? "");

  const initOpeningHours = parseOpeningHours(business.opening_hours);
  const [openingDays, setOpeningDays] = useState(initOpeningHours.days);
  const [openingStart, setOpeningStart] = useState(initOpeningHours.start);
  const [openingEnd, setOpeningEnd] = useState(initOpeningHours.end);

  const toggleDay = (day) => {
    setOpeningDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]));
  };

  function handleSubmit(e) {
    e.preventDefault();
    const opening_hours = {};
    openingDays.forEach((day) => { opening_hours[day] = `${openingStart}-${openingEnd}`; });

    const contact = {};
    if (phone.trim()) contact.phone = phone.trim();
    if (email.trim()) contact.email = email.trim();

    onSubmit({
      name: name.trim(),
      category: category.trim() || null,
      description_nl: descriptionNl.trim() || null,
      description_en: descriptionEn.trim() || null,
      website: website.trim() || null,
      contact: Object.keys(contact).length ? contact : null,
      opening_hours,
      // Real bug found live while building this form: `order_active`/
      // `book_active` default to `true` at the DB column level (migration
      // 048) even for a business with no order/book link at all — a
      // pre-existing, disclosed gap (`docs/KNOWN_ISSUES.md`-adjacent fix in
      // `business.auth.service.js:registerBusiness`, which only stops NEW
      // rows from being born inconsistent). This endpoint's own update
      // guard 400s ANY edit — including one that never touches these
      // fields — whenever the row's stored `*_active` is true with no
      // matching link. This form has no UI for order/book at all (genuine
      // LocalChoice-only concepts), so it re-asserts a consistent pair on
      // every save from whatever the location's own real link state is,
      // the same normalization `LocationForm.jsx` already does for
      // LocalChoice, rather than leaving a pre-existing bad default in
      // place to keep failing every future edit too.
      order_active: !!business.order_link,
      book_active: !!business.book_link,
    });
  }

  return (
    <form id={id} onSubmit={handleSubmit} className="space-y-4">
      <Field label="Name">
        <Input value={name} onChange={(e) => setName(e.target.value)} />
      </Field>

      <Field label="Category">
        <Input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Eat & Drink" />
      </Field>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Description (NL)">
          <Textarea rows={3} value={descriptionNl} onChange={(e) => setDescriptionNl(e.target.value)} className="border border-border bg-surface" />
        </Field>
        <Field label="Description (EN)">
          <Textarea rows={3} value={descriptionEn} onChange={(e) => setDescriptionEn(e.target.value)} className="border border-border bg-surface" />
        </Field>
      </div>

      <Field label="Website">
        <Input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://example.com" />
      </Field>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Contact phone">
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0031 20 123 4567" />
        </Field>
        <Field label="Contact email">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="hello@example.com" />
        </Field>
      </div>

      <div className="space-y-3 rounded-lg border border-border bg-surface p-4">
        <div className="flex items-center gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-charcoal">Opening hours</p>
          {business.weekly_hours && <p className="text-xs text-muted-fg">These hours were set per day by the business. Saving here does not change them.</p>}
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
              onClick={() => toggleDay(day)}
              className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                openingDays.includes(day) ? "border-gold bg-gold/15 text-gold" : "border-border bg-surface text-muted-fg hover:bg-surface-muted"
              }`}
            >
              {DAY_LABELS[day]}
            </button>
          ))}
        </div>
        {openingDays.length > 0 && (
          <div className="grid grid-cols-2 gap-4">
            <Field label="From">
              <Input type="time" value={openingStart} onChange={(e) => setOpeningStart(e.target.value)} />
            </Field>
            <Field label="To">
              <Input type="time" value={openingEnd} onChange={(e) => setOpeningEnd(e.target.value)} />
            </Field>
          </div>
        )}
      </div>
    </form>
  );
}
