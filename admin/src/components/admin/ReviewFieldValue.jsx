"use client";

/**
 * One value of a location or Gift change request, as Admin needs to judge it. The review route carries photos, hours and lists as well as
 * plain text (BACKEND/services/business.onboarding.service.js: REVIEWED_LOCATION_FIELDS, REVIEWED_GIFT_FIELDS), so a value cannot just be
 * printed as a string: an array of photos has to be looked at.
 */
const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const MONEY_FIELDS = ["price_cents", "value_cents", "reference_value_cents", "flexible_markup_cents"];

const USAGE_LABELS = { on_site: "At the business", pickup: "Pickup", delivery: "Delivery", at_home: "At the customer's location" };

export const REVIEW_FIELD_LABELS = {
  name: "Name",
  kvk_number: "KVK number",
  category: "Category",
  main_category_id: "Category (id)",
  category_label_id: "Subcategory (id)",
  address: "Address",
  city_id: "City (id)",
  coordinates: "Map location",
  description_nl: "Description (NL)",
  description_en: "Description (EN)",
  why_selected_intro_nl: "Why selected (NL)",
  why_selected_intro_en: "Why selected (EN)",
  website: "Website",
  contact: "Contact",
  social_links: "Social links",
  opening_hours: "Opening hours (one range per day)",
  weekly_hours: "Opening hours",
  images: "Photos, in order",
  image_meta: "Photo categories and descriptions",
  cuisine_tags: "Cuisine",
  place_type: "Place type",
  meal_times: "Meal times",
  store_type: "Store type",
  product_tags: "Products",
  features: "Features",
  experience_type: "Experience type",
  suitable_for: "Suitable for",
  indoor_outdoor: "Indoor or outdoor",
  service_location: "Service location",
  type: "Gift type",
  title_nl: "Title (NL)",
  title_en: "Title (EN)",
  image_url: "Main image",
  inclusions: "What's included",
  delivery_enabled: "Home delivery",
  usage_options: "Where to use",
  menu_photo_id: "Menu & Prices reference (menu photo id)",
  show_value_on_voucher: "Show value on voucher (buyer only)",
  allergens_nl: "Allergens (NL)",
  allergens_en: "Allergens (EN)",
  price_cents: "Price",
  value_cents: "Value",
  reference_value_cents: "Reference value (t.w.v.)",
  is_flexible_value: "Flexible value",
  flexible_markup_cents: "Flexible markup",
  offer_conditions_nl: "Terms (NL)",
  offer_conditions_en: "Terms (EN)",
  validity_days: "Validity (days)",
  end_date: "End date",
};

const isEmptyValue = (value) => value == null || value === "" || (Array.isArray(value) && value.length === 0);

function Photos({ urls }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {urls.map((url, index) => (
        <li key={url}>
          <a href={url} target="_blank" rel="noopener noreferrer" title={`Photo ${index + 1}`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- merchant-uploaded photo, shown at thumbnail size */}
            <img src={url} alt={`Photo ${index + 1}`} className="size-16 rounded-md border border-border object-cover" />
          </a>
        </li>
      ))}
    </ul>
  );
}

function Lines({ entries }) {
  return (
    <dl className="space-y-0.5">
      {entries.map(([label, text]) => (
        <div key={label} className="flex gap-1.5">
          <dt className="capitalize text-muted-fg">{label}:</dt>
          <dd className="break-words">{text}</dd>
        </div>
      ))}
    </dl>
  );
}

const periodsText = (periods) => (Array.isArray(periods) && periods.length ? periods.map((p) => `${p.open}–${p.close}`).join(", ") : "Closed");

export default function ReviewFieldValue({ field, value }) {
  if (isEmptyValue(value)) return "—";

  if (field === "images") return <Photos urls={value} />;
  if (field === "image_url") return <Photos urls={[value]} />;
  if (field === "weekly_hours") return <Lines entries={DAYS.map((day) => [day, periodsText(value[day])])} />;
  if (field === "opening_hours") return <Lines entries={DAYS.filter((day) => value[day]).map((day) => [day, value[day]])} />;
  if (field === "coordinates") return `${value.lat}, ${value.lng}`;
  if (field === "image_meta") {
    const rows = Object.values(value).filter((meta) => meta?.category || meta?.alt);
    return rows.length ? <ul className="space-y-0.5">{rows.map((meta, index) => <li key={index}>{[meta.category, meta.alt].filter(Boolean).join(" · ")}</li>)}</ul> : "—";
  }
  if (MONEY_FIELDS.includes(field)) return `€${(value / 100).toFixed(2)}`;
  if (typeof value === "boolean") return value ? "Yes" : "No";
  // #34 / #40: the Gift's usage options in words
  if (field === "usage_options" && Array.isArray(value)) return value.map((v) => USAGE_LABELS[v] ?? v).join(", ");
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "object") return <Lines entries={Object.entries(value).filter(([, text]) => !isEmptyValue(text)).map(([label, text]) => [label, String(text)])} />;
  return <span className="whitespace-pre-line break-words">{String(value)}</span>;
}
