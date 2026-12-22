"use client";

/**
 * Onboarding Admin (Bug #11) — Admin-Assisted Onboarding Wizard.
 *
 * One Admin wizard ON TOP OF existing onboarding:
 *   Step 1: Quick Add business/contact
 *   Step 2: Account/details (location, address, geocoding coordinates)
 *   Step 3: First Gift (pricing, value, conditions, category) + Payout details
 *   Step 4: Joint review (joint inspection, audited corrections, verification, approval)
 *   Step 5: Subscription payment (real Mollie link; "Check payment status" asks Mollie - an admin can never assert a payment)
 *   Step 6: Admin Confirm Go Live & Handover (the existing 9-guard panel, atomic RPC, account handover)
 *
 * Core capabilities enforced:
 *   - Autosave with debounce & visual feedback
 *   - Prefill across all steps on reload or draft switch
 *   - Resume exact step based on server state & completion
 *   - Skip incomplete drafts only / list & pick drafts to resume
 *   - Hand over the same merchant account (invite token & set-password link)
 *   - Audited corrections logged to audit trail
 *   - Strict rule: approval & payment alone NEVER mean LIVE; Confirm Go Live is required.
 */

import { useState, useEffect, useRef, useMemo, Suspense } from "react";
import TranslationConfirm from "@/components/admin/TranslationConfirm";
import { PartnerOfferPicker, offerLabel } from "@/components/admin/PartnerOfferPicker";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Clock,
  ExternalLink,
  Copy,
  Check,
  Building2,
  Gift,
  FileCheck2,
  CreditCard,
  Rocket,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  ShieldCheck,
  Save,
  QrCode,
  PartyPopper,
  AlertCircle,
  UserCheck,
} from "lucide-react";

import PageHeader from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { useOnboardingReviewDetail } from "@/hooks/useOnboardingReviews";
import { PaidAwaitingActivationPanel } from "@/components/admin/PaidAwaitingActivationPanel";
import {
  useAssistedOptions,
  useAssistedDrafts,
  useAssistedDraft,
  useSaveAssistedDraft,
  useSubmitAndApproveAssisted,
  useGeneratePaymentLink,
  useVerifyAssistedPayment,
  useHandoverAccount,
} from "@/hooks/useAssistedOnboarding";
import { ONBOARDING_STATUS_STYLE, ONBOARDING_STATUS_LABEL } from "@/lib/onboardingStatus";
import { useAdminLocale } from "@/lib/adminI18n/AdminLocaleProvider";
import { formatDate } from "@/utils";

// Map & geocode picker
const GiveReGeocodePicker = dynamic(() => import("@/components/admin/GiveReGeocodePicker"), {
  ssr: false,
  loading: () => <div className="h-56 animate-pulse rounded-md border border-border bg-surface-muted" />,
});

const STEPS = [
  { id: 1, title: "Quick Add", icon: Building2, desc: "Business & contact" },
  { id: 2, title: "Details", icon: FileCheck2, desc: "Address & profile" },
  { id: 3, title: "First Gift", icon: Gift, desc: "Offer & terms" },
  { id: 4, title: "Joint Review", icon: ShieldCheck, desc: "Verify & approve" },
  { id: 5, title: "Subscription", icon: CreditCard, desc: "Payment link & check" },
  { id: 6, title: "Go Live & Handover", icon: Rocket, desc: "Activate & invite" },
];

// Category lists, voucher denominations and plan prices all come from the
// backend (GET .../assisted/options) - never hardcoded here, so the wizard can
// only ever offer values the real validators accept.
const giftCategoryLabel = (slug) => slug.replace(/_/g, " & ").replace(/\b\w/g, (c) => c.toUpperCase());

// Client report 21 Dec 2026: the same validity rule and choices as regular Gift creation (Gift maker step 2): at least 24 months,
// stored as days (731 = 24 months incl. a possible leap day). The old 365-day default was below the server minimum, so guided
// onboarding could not get past Step 3.
const GIFT_VALIDITY_OPTIONS = [
  { months: 24, days: 731 },
  { months: 36, days: 1096 },
  { months: 48, days: 1461 },
];
const GIFT_VALIDITY_DEFAULT_DAYS = GIFT_VALIDITY_OPTIONS[0].days;
function validityLabel(days) {
  const o = GIFT_VALIDITY_OPTIONS.find((x) => x.days === Number(days));
  if (!o) return `${days} days`;
  return o.months === 24 ? "24 months (standard)" : `${o.months} months`;
}

function formatEuro(cents) {
  if (cents == null || isNaN(cents)) return "€0.00";
  return `€${(cents / 100).toFixed(2)}`;
}

function hasFiniteCoordinates(coords) {
  return Number.isFinite(coords?.lat) && Number.isFinite(coords?.lng);
}

// Gebruik & Contact V2.6 (client brief 18 Dec 2026), Step 3: how the first Gift can be used, saved on this Gift only. The four boxes
// start unchecked; "Is vooraf contact nodig?" is asked once for In de zaak / Afhalen; Bezorgen / Aan huis always use direct contact.
const USAGE_METHODS = ["on_site", "pickup", "delivery", "at_home"];
const CONTACT_METHODS = ["on_site", "pickup"];
const DIRECT_METHODS = ["delivery", "at_home"];
// Method names are rendered per admin language (not via the screen dictionary: its "Delivery" is "Bezorging" elsewhere).
const USAGE_METHOD_LABEL = {
  on_site: { en: "On site", nl: "In de zaak" },
  pickup: { en: "Pickup", nl: "Afhalen" },
  delivery: { en: "Delivery", nl: "Bezorgen" },
  at_home: { en: "Service at home", nl: "Aan huis" },
};
const CONTACT_RULE_OPTIONS = [
  { value: "none", label: "No, advance contact is not needed.", heading: "No advance contact needed" },
  { value: "recommended", label: "I recommend getting in touch first.", heading: "Advance contact recommended" },
  { value: "required", label: "Yes, book or order in advance.", heading: "Booking or ordering in advance required" },
];
const contactHeading = (v) => CONTACT_RULE_OPTIONS.find((o) => o.value === v)?.heading ?? null;

/** The contact rules the server stores: one per selected In de zaak / Afhalen (the shared answer unless adjusted per method). */
function effectiveUsageContact(methods, shared, byMethod, perMethod) {
  const out = {};
  for (const m of CONTACT_METHODS) {
    if (!methods.includes(m)) continue;
    const v = perMethod ? byMethod[m] : shared;
    if (v) out[m] = v;
  }
  return Object.keys(out).length ? out : null;
}

function usageStepIssue(methods, contact) {
  if (!methods.length) return "Select at least one option for this Gift.";
  if (CONTACT_METHODS.some((m) => methods.includes(m) && !contact?.[m])) return "Answer “Do customers need to get in touch first?” for this Gift.";
  return null;
}

function ContactRuleRadios({ name, value, onChange }) {
  return (
    <div role="radiogroup" className="space-y-1.5">
      {CONTACT_RULE_OPTIONS.map((o) => (
        <label key={o.value} className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-xs cursor-pointer has-[:checked]:border-gold has-[:checked]:bg-gold/5">
          <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="accent-gold" data-testid={`${name}-${o.value}`} />
          <span>{o.label}</span>
        </label>
      ))}
    </div>
  );
}

function UsageContactSection({ methods, shared, byMethod, perMethod, instrNl, instrEn, phone, onChange }) {
  const lang = useAdminLocale()?.locale === "nl" ? "nl" : "en";
  const [showInstructions, setShowInstructions] = useState(!!(instrNl || instrEn));
  const label = (m) => USAGE_METHOD_LABEL[m][lang];
  const contactSel = CONTACT_METHODS.filter((m) => methods.includes(m));
  const directSel = DIRECT_METHODS.filter((m) => methods.includes(m));
  const both = contactSel.length === 2;
  const contact = effectiveUsageContact(methods, shared, byMethod, perMethod && both);

  const toggleMethod = (m, on) => {
    const next = USAGE_METHODS.filter((x) => (x === m ? on : methods.includes(x)));
    const patch = { methods: next };
    // Leaving "per method" when one of the two goes: the remaining method's own answer becomes the shared one.
    if (perMethod && !(next.includes("on_site") && next.includes("pickup"))) {
      const rest = CONTACT_METHODS.find((x) => next.includes(x));
      patch.perMethod = false;
      if (rest && byMethod[rest]) patch.shared = byMethod[rest];
    }
    onChange(patch);
  };

  // Customer preview: method names, then the rule heading (one line per method when adjusted per method).
  const previewLines = [];
  if (contactSel.length) {
    if (perMethod && both && byMethod.on_site !== byMethod.pickup) {
      for (const m of contactSel) previewLines.push({ key: m, methods: [m], heading: contactHeading(byMethod[m]) });
    } else {
      previewLines.push({ key: "contact", methods: contactSel, heading: contactHeading(contact?.[contactSel[0]]) });
    }
  }
  if (directSel.length) previewLines.push({ key: "direct", methods: directSel, heading: "Contact the business" });

  return (
    <div className="rounded-lg border border-border p-4 bg-background space-y-3" data-testid="usage-section">
      <div>
        <h3 className="text-sm font-semibold text-charcoal">How can this Gift be used?</h3>
        <p className="text-xs text-muted-fg mt-0.5">Saved on this Gift only.</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {USAGE_METHODS.map((m) => (
          <label key={m} className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-xs cursor-pointer" data-testid={`usage-${m}`}>
            <Checkbox checked={methods.includes(m)} onCheckedChange={(v) => toggleMethod(m, v === true)} />
            <span data-no-translate>{label(m)}</span>
          </label>
        ))}
      </div>
      {!methods.length && <p className="text-xs text-muted-fg">Select at least one option for this Gift.</p>}

      {contactSel.length > 0 && (
        <div className="space-y-2" data-testid="usage-contact">
          <p className="text-xs font-semibold text-charcoal">Do customers need to get in touch first?</p>
          {perMethod && both ? (
            contactSel.map((m) => (
              <div key={m} className="space-y-1">
                <p className="text-xs text-muted-fg" data-no-translate>{label(m)}</p>
                <ContactRuleRadios name={`usage-contact-${m}`} value={byMethod[m] ?? ""} onChange={(v) => onChange({ byMethod: { ...byMethod, [m]: v } })} />
              </div>
            ))
          ) : (
            <ContactRuleRadios name="usage-contact" value={shared} onChange={(v) => onChange({ shared: v })} />
          )}
          {both && (
            <label className="flex items-center gap-2 text-xs cursor-pointer" data-testid="usage-per-method">
              <Checkbox
                checked={perMethod}
                onCheckedChange={(v) => {
                  if (v === true) onChange({ perMethod: true, byMethod: { on_site: byMethod.on_site || shared, pickup: byMethod.pickup || shared } });
                  else onChange({ perMethod: false, shared: shared || byMethod.on_site || byMethod.pickup || "" });
                }}
              />
              <span>Adjust per usage option</span>
            </label>
          )}
        </div>
      )}
      {directSel.length > 0 && (
        <p className="text-xs text-muted-fg" data-testid="usage-direct-note">Delivery and Service at home always use direct contact with the business.</p>
      )}

      {methods.length > 0 && (
        <p className="text-xs text-muted-fg">
          {phone ? (
            <><span>Customers contact the business via its public phone number:</span> <span data-no-translate className="font-medium text-charcoal">{phone}</span></>
          ) : (
            <span>Add the business phone number in Step 1 so customers can get in touch.</span>
          )}
        </p>
      )}

      {showInstructions ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="usage-instr-nl" className="text-xs">Extra instructions (NL)</Label>
            <Textarea id="usage-instr-nl" rows={2} maxLength={500} value={instrNl} onChange={(e) => onChange({ instrNl: e.target.value })} className="text-xs" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="usage-instr-en" className="text-xs">Extra instructions (EN)</Label>
            <Textarea id="usage-instr-en" rows={2} maxLength={500} value={instrEn} onChange={(e) => onChange({ instrEn: e.target.value })} className="text-xs" />
          </div>
        </div>
      ) : (
        <button type="button" className="text-xs text-gold underline cursor-pointer" onClick={() => setShowInstructions(true)}>Add extra instructions (optional)</button>
      )}

      {previewLines.length > 0 && (
        <div className="rounded-md bg-surface-muted px-3 py-2 space-y-1" data-testid="usage-preview">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-fg">Customer preview</p>
          {previewLines.map((line) => (
            <p key={line.key} className="text-xs text-charcoal">
              <span data-no-translate>{line.methods.map(label).join(" · ")}</span>
              {line.heading && <> — <span>{line.heading}</span></>}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

function AssistedOnboardingWizard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();

  // LocalGifts-only feature: it lives in the LG admin portal exclusively (no /admin/... route exists).
  const basePath = "/lg-admin/onboarding";
  const urlPartnerId = searchParams.get("partnerId") || null;
  const urlStep = parseInt(searchParams.get("step") || "0", 10);

  // Queries & Mutations
  const { data: draftsData, isLoading: draftsLoading, refetch: refetchDrafts } = useAssistedDrafts();
  const { data: draftData, isLoading: draftLoading, refetch: refetchDraft } = useAssistedDraft(urlPartnerId);
  const selectedOffer = draftData?.offer?.selected_partner ? draftData.offer : null; // null = Standard

  const saveDraftMutation = useSaveAssistedDraft();
  const submitApproveMutation = useSubmitAndApproveAssisted(urlPartnerId);
  const paymentLinkMutation = useGeneratePaymentLink(urlPartnerId);
  const verifyPaymentMutation = useVerifyAssistedPayment(urlPartnerId);
  const handoverMutation = useHandoverAccount(urlPartnerId);
  const { data: options } = useAssistedOptions();
  const { data: reviewDetail } = useOnboardingReviewDetail(urlPartnerId);

  // Active Partner & Step
  const [partnerId, setPartnerId] = useState(urlPartnerId);
  const [activeStep, setActiveStep] = useState(urlStep > 0 ? urlStep : 1);
  const [skipDrafts, setSkipDrafts] = useState(!!urlPartnerId);

  // Autosave status state
  const [saveStatus, setSaveStatus] = useState("idle"); // 'idle' | 'saving' | 'saved' | 'error'
  const [copiedLink, setCopiedLink] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successNotice, setSuccessNotice] = useState("");

  // Step 1: Quick Add form state
  const [businessName, setBusinessName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [contactName, setContactName] = useState("");
  const [locale, setLocale] = useState("nl");
  const [category, setCategory] = useState("");

  // Step 2: Location form state
  const [address, setAddress] = useState("");
  const [coordinates, setCoordinates] = useState(null);
  const [descNl, setDescNl] = useState("");
  const [descEn, setDescEn] = useState("");
  const [website, setWebsite] = useState("");
  const [kvkNumber, setKvkNumber] = useState("");

  // Step 3: First Gift & Payout state
  const [giftTitleNl, setGiftTitleNl] = useState("");
  const [giftTitleEn, setGiftTitleEn] = useState("");
  const [giftDescNl, setGiftDescNl] = useState("");
  const [giftDescEn, setGiftDescEn] = useState("");
  const [giftCategory, setGiftCategory] = useState("");
  const [giftType, setGiftType] = useState("value");
  const [priceCents, setPriceCents] = useState(0);
  const [valueCents, setValueCents] = useState(0);
  const [conditionsNl, setConditionsNl] = useState("");
  const [conditionsEn, setConditionsEn] = useState("");
  const [validityDays, setValidityDays] = useState(GIFT_VALIDITY_DEFAULT_DAYS);
  const [giftImageUrl, setGiftImageUrl] = useState("");
  // Gebruik & Contact V2.6: unchecked until the Admin chooses (never prefilled for the first Gift)
  const [usageMethods, setUsageMethods] = useState([]);
  const [usageShared, setUsageShared] = useState("");
  const [usageByMethod, setUsageByMethod] = useState({});
  const [usagePerMethod, setUsagePerMethod] = useState(false);
  const [usageInstrNl, setUsageInstrNl] = useState("");
  const [usageInstrEn, setUsageInstrEn] = useState("");
  // Payout details
  const [accountHolder, setAccountHolder] = useState("");
  const [iban, setIban] = useState("");
  const [bankName, setBankName] = useState("");

  // Step 4: Verification checklist
  // Never pre-ticked: the admin must actively confirm what they verified.
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [inPersonVerified, setInPersonVerified] = useState(false);
  const [translationsOk, setTranslationsOk] = useState(false); // same NL/EN check as the review page
  const [offerMonths, setOfferMonths] = useState(0); // Selected Partners: Standard unless Admin picks 3 / 6 / 9 free months
  const [offerReason, setOfferReason] = useState("");
  const [offerTermsOk, setOfferTermsOk] = useState(false); // Step 5, Selected offer only
  const [verificationNote, setVerificationNote] = useState("");

  // Step 5: Subscription payment
  const [planType, setPlanType] = useState("day_one");
  const [checkoutUrl, setCheckoutUrl] = useState("");
  const [paymentVerified, setPaymentVerified] = useState(false);
  const [existingDraftId, setExistingDraftId] = useState(null);
  const [handoverEmail, setHandoverEmail] = useState("");

  // Step 6: Handover
  const [handoverData, setHandoverData] = useState(null);

  // Sync state when draftData is fetched/prefilled
  // Hydrates local form state from the URL / server draft (one-way sync from an external source).
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (urlPartnerId) {
      setPartnerId(urlPartnerId);
      setSkipDrafts(true);
    }
  }, [urlPartnerId]);

  // Local form state is hydrated ONCE per draft. A later refetch (every autosave
  // invalidates the draft query) must NOT overwrite what the admin is typing -
  // that used to silently revert fields typed after the save snapshot.
  const hydratedForRef = useRef(null);
  useEffect(() => {
    if (draftData) {
      const hydrateId = draftData.partner?.id ?? null;
      if (hydratedForRef.current === hydrateId) {
        // refetch of the same draft: only pick up server-owned facts
        if (draftData.subscription?.status === "active" || ["paid_awaiting_activation", "live"].includes(draftData.partner?.onboarding_status)) {
          setPaymentVerified(true);
        }
        return;
      }
      hydratedForRef.current = hydrateId;
      const p = draftData.partner || {};
      const l = draftData.location || {};
      const g = draftData.gift || {};
      const po = draftData.payout || {};

      setBusinessName(p.name || "");
      setEmail(p.email || "");
      setHandoverEmail(p.email || "");
      setPhone(l.contact?.phone || "");
      setContactName(l.contact?.contact_name || "");
      setLocale(p.locale || "nl");
      setCategory(l.category || "");

      setAddress(l.address || "");
      setCoordinates(l.coordinates || null);
      setDescNl(l.description_nl || "");
      setDescEn(l.description_en || "");
      setWebsite(l.website || "");
      setKvkNumber(l.kvk_number || "");

      setGiftTitleNl(g.title_nl || "");
      setGiftTitleEn(g.title_en || "");
      setGiftDescNl(g.description_nl || "");
      setGiftDescEn(g.description_en || "");
      setGiftCategory(g.category || "");
      setGiftType(g.type || "value");
      setPriceCents(g.price_cents || 0);
      setValueCents(g.value_cents || 0);
      setConditionsNl(g.offer_conditions_nl || "");
      setConditionsEn(g.offer_conditions_en || "");
      setValidityDays(Math.max(Number(g.validity_days) || 0, GIFT_VALIDITY_DEFAULT_DAYS));
      setGiftImageUrl(g.image_url || "");
      {
        const methods = USAGE_METHODS.filter((m) => (g.usage_options || []).includes(m));
        const c = g.usage_contact && typeof g.usage_contact === "object" ? g.usage_contact : {};
        const differs = methods.includes("on_site") && methods.includes("pickup") && c.on_site && c.pickup && c.on_site !== c.pickup;
        setUsageMethods(methods);
        setUsageShared(c.on_site || c.pickup || "");
        setUsageByMethod({ on_site: c.on_site || "", pickup: c.pickup || "" });
        setUsagePerMethod(!!differs);
        setUsageInstrNl(g.usage_instructions_nl || "");
        setUsageInstrEn(g.usage_instructions_en || "");
      }

      setAccountHolder(po.account_holder_name || "");
      setIban(po.iban || "");
      setBankName(po.bank_name || "");

      setPhoneVerified(p.phone_verified === true);
      setInPersonVerified(p.in_person_verified === true);
      setVerificationNote(p.verification_note || "");

      if (draftData.subscription?.status === "active" || p.onboarding_status === "paid_awaiting_activation" || p.onboarding_status === "live") {
        setPaymentVerified(true);
      }

      // If no explicit step in URL, resume at server-computed exact step!
      if (!urlStep && draftData.currentStep) {
        setActiveStep(draftData.currentStep);
      }
    }
  }, [draftData, urlStep]);

  /* eslint-enable react-hooks/set-state-in-effect */

  // The embedded Go Live panel flips the business to live; refresh the wizard's own copy of the draft.
  const reviewStatus = reviewDetail?.partner?.onboarding_status;
  const draftStatus = draftData?.partner?.onboarding_status;
  useEffect(() => {
    if (reviewStatus === "live" && draftStatus && draftStatus !== "live") refetchDraft();
  }, [reviewStatus, draftStatus, refetchDraft]);

  // Sync step changes into URL so refreshing preserves the exact step
  const navigateToStep = (newStep, currentPartnerId = partnerId) => {
    setActiveStep(newStep);
    setErrorMessage("");
    setSuccessNotice("");
    const params = new URLSearchParams();
    if (currentPartnerId) params.set("partnerId", currentPartnerId);
    params.set("step", newStep.toString());
    router.replace(`${basePath}/assisted?${params.toString()}`);
  };

  // Clears every field so "Start New Business" / "Switch Draft" never leaks the
  // previous business's data into the next one.
  const resetForm = () => {
    hydratedForRef.current = null;
    clearTimeout(autosaveTimeoutRef.current);
    setBusinessName(""); setEmail(""); setPhone(""); setContactName(""); setLocale("nl"); setCategory("");
    setAddress(""); setCoordinates(null); setDescNl(""); setDescEn(""); setWebsite(""); setKvkNumber("");
    setGiftTitleNl(""); setGiftTitleEn(""); setGiftDescNl(""); setGiftDescEn("");
    setGiftCategory(""); setGiftType("value"); setPriceCents(0); setValueCents(0);
    setConditionsNl(""); setConditionsEn(""); setValidityDays(GIFT_VALIDITY_DEFAULT_DAYS); setGiftImageUrl("");
    setUsageMethods([]); setUsageShared(""); setUsageByMethod({}); setUsagePerMethod(false); setUsageInstrNl(""); setUsageInstrEn("");
    setAccountHolder(""); setIban(""); setBankName("");
    setPhoneVerified(false); setInPersonVerified(false); setVerificationNote("");
    setTranslationsOk(false); setOfferMonths(0); setOfferReason(""); setOfferTermsOk(false);
    setPlanType("day_one"); setCheckoutUrl(""); setPaymentVerified(false); setHandoverData(null);
    setErrorMessage(""); setSuccessNotice(""); setExistingDraftId(null);
  };

  // One payload for autosave AND the step buttons. Blank/zero fields are
  // simply omitted - the server treats them as "not provided", so autosave can
  // never wipe or invent data (no default price, no placeholder title).
  const buildSavePayload = () => {
    const gift = {
      title_nl: giftTitleNl, title_en: giftTitleEn,
      description_nl: giftDescNl, description_en: giftDescEn,
      offer_conditions_nl: conditionsNl, offer_conditions_en: conditionsEn,
      category: giftCategory, type: giftType,
      validity_days: validityDays || undefined,
      image_url: giftImageUrl || undefined,
      price_cents: priceCents > 0 ? priceCents : undefined,
      value_cents: giftType === "value" && valueCents > 0 ? valueCents : undefined,
      // only the selected methods and their rules are sent (V2.6 page 3)
      usage_options: usageMethods,
      usage_contact: effectiveUsageContact(usageMethods, usageShared, usageByMethod, usagePerMethod && usageMethods.includes("on_site") && usageMethods.includes("pickup")),
      usage_instructions_nl: usageInstrNl,
      usage_instructions_en: usageInstrEn,
    };
    return {
      partner: { name: businessName, email, locale },
      location: {
        name: businessName, address, coordinates, category,
        description_nl: descNl, description_en: descEn,
        phone, contact_name: contactName, website, kvk_number: kvkNumber,
      },
      gift,
      payout: { account_holder_name: accountHolder, iban, bank_name: bankName },
    };
  };

  // Saves run strictly one after another, and a step button supersedes any pending
  // autosave (it carries the full state). Two overlapping saves used to both create
  // the first Gift, leaving the business with duplicates.
  const saveChainRef = useRef(Promise.resolve());
  const queuedSave = (payload) => {
    clearTimeout(autosaveTimeoutRef.current);
    const run = saveChainRef.current.catch(() => {}).then(() => saveDraftMutation.mutateAsync(payload));
    saveChainRef.current = run;
    return run;
  };

  // Autosave debounced trigger
  const autosaveTimeoutRef = useRef(null);
  // The autosave timer fires after the field's new value has rendered; reading the payload builder from the render that
  // scheduled it sent the value from BEFORE the change (found 21 Dec 2026 while testing the validity choice).
  const latestPayloadRef = useRef(buildSavePayload);
  useEffect(() => { latestPayloadRef.current = buildSavePayload; });

  const triggerAutosave = () => {
    if (!partnerId) return; // Autosave after initial creation
    setSaveStatus("saving");
    clearTimeout(autosaveTimeoutRef.current);

    autosaveTimeoutRef.current = setTimeout(async () => {
      try {
        await queuedSave({ partnerId, ...latestPayloadRef.current() });
        setSaveStatus("saved");
        setTimeout(() => setSaveStatus("idle"), 2500);
      } catch (err) {
        console.error("Autosave error:", err);
        setSaveStatus("error");
      }
    }, 1200);
  };

  // Handle Step 1 Save & Continue
  const handleStep1Submit = async (e) => {
    e?.preventDefault();
    setErrorMessage("");
    if (!businessName.trim()) {
      setErrorMessage("Business name is required.");
      return;
    }
    if (!email.trim()) {
      setErrorMessage("Contact email is required.");
      return;
    }
    if (!category) {
      setErrorMessage("Choose a business category.");
      return;
    }

    try {
      setSaveStatus("saving");
      setExistingDraftId(null);
      const res = await queuedSave({
        partnerId,
        partner: { name: businessName, email, locale },
        location: { name: businessName, category, phone, contact_name: contactName },
      });

      const newPartnerId = res.partnerId || partnerId;
      setPartnerId(newPartnerId);
      setSaveStatus("saved");
      navigateToStep(2, newPartnerId);
    } catch (err) {
      setErrorMessage(err.data?.message || err.message || "Failed to save Step 1");
      if (err.data?.existingPartnerId) setExistingDraftId(err.data.existingPartnerId);
      setSaveStatus("error");
    }
  };

  // Handle Step 2 Save & Continue
  const handleStep2Submit = async (e) => {
    e?.preventDefault();
    setErrorMessage("");
    if (!address.trim()) {
      setErrorMessage("Address is required.");
      return;
    }
    if (!hasFiniteCoordinates(coordinates)) {
      setErrorMessage("Please select valid coordinates on the map.");
      return;
    }
    if (!descNl.trim() || !descEn.trim()) {
      setErrorMessage("Both Dutch and English descriptions are required.");
      return;
    }

    try {
      setSaveStatus("saving");
      await queuedSave({ partnerId, ...buildSavePayload() });
      setSaveStatus("saved");
      navigateToStep(3);
    } catch (err) {
      setErrorMessage(err.data?.message || err.message || "Failed to save Step 2");
      setSaveStatus("error");
    }
  };

  // Handle Step 3 Save & Continue
  const handleStep3Submit = async (e) => {
    e?.preventDefault();
    setErrorMessage("");
    if (!giftTitleNl.trim() || !giftTitleEn.trim()) {
      setErrorMessage("Both Dutch and English gift titles are required.");
      return;
    }
    if (!giftCategory) {
      setErrorMessage("Choose a Gift category.");
      return;
    }
    if (priceCents <= 0 || (giftType === "value" && valueCents <= 0)) {
      setErrorMessage(giftType === "value" ? "Choose the voucher value and set a price above €0." : "Set a price above €0.");
      return;
    }
    const usageIssue = usageStepIssue(usageMethods, effectiveUsageContact(usageMethods, usageShared, usageByMethod, usagePerMethod && usageMethods.includes("on_site") && usageMethods.includes("pickup")));
    if (usageIssue) {
      setErrorMessage(usageIssue);
      return;
    }
    if (!accountHolder.trim() || !iban.trim() || !bankName.trim()) {
      setErrorMessage("Payout details (account holder, IBAN and bank name) are needed before the review.");
      return;
    }

    try {
      setSaveStatus("saving");
      await queuedSave({ partnerId, ...buildSavePayload() });
      setSaveStatus("saved");
      navigateToStep(4);
    } catch (err) {
      setErrorMessage(err.data?.message || err.message || "Failed to save Step 3");
      setSaveStatus("error");
    }
  };

  // Handle Step 4 Joint Review Approval
  const handleStep4Approve = async () => {
    setErrorMessage("");
    if (!phoneVerified && !inPersonVerified) {
      setErrorMessage("Confirm at least one verification (Phone or In-Person) before approving.");
      return;
    }
    if (!translationsOk) {
      setErrorMessage("Check the Dutch and English Gift text and confirm the translations before approving.");
      return;
    }

    try {
      setSaveStatus("saving");
      await submitApproveMutation.mutateAsync({
        verification: {
          phone_verified: phoneVerified,
          in_person_verified: inPersonVerified,
          verification_note: verificationNote,
        },
        translations_confirmed: translationsOk,
        offer: { freeMonths: offerMonths, reason: offerReason || null },
      });
      setSaveStatus("saved");
      setSuccessNotice("Business and first Gift approved. Next: subscription payment (the business is NOT live yet).");
      setTimeout(() => navigateToStep(5), 1000);
    } catch (err) {
      setErrorMessage(err.data?.message || err.message || "Approval failed");
      setSaveStatus("error");
    }
  };

  // Handle Step 5 Generate Mollie Payment Link
  const handleGeneratePaymentLink = async () => {
    setErrorMessage("");
    try {
      const res = await paymentLinkMutation.mutateAsync({ plan_type: planType, terms_accepted: selectedOffer ? offerTermsOk : false });
      if (res?.checkoutUrl) {
        setCheckoutUrl(res.checkoutUrl);
      }
    } catch (err) {
      setErrorMessage(err.data?.message || err.message || "Failed to generate payment link");
    }
  };

  // Handle Step 5 "Check payment status" - asks Mollie; the admin can never
  // assert that a payment happened.
  const handleVerifyPayment = async () => {
    setErrorMessage("");
    setSuccessNotice("");
    try {
      const res = await verifyPaymentMutation.mutateAsync();
      if (res?.paid) {
        setPaymentVerified(true);
        setSuccessNotice("Mollie confirms the payment. The business is paid and waiting for Admin Confirm Go Live (it is NOT live yet).");
        setTimeout(() => navigateToStep(6), 1200);
      } else {
        setErrorMessage(`Mollie does not show this payment as paid yet (status: ${res?.mollieStatus || "unknown"}). Ask the merchant to finish paying on the link, then check again.`);
      }
    } catch (err) {
      setErrorMessage(err.data?.message || err.message || "Could not check the payment");
    }
  };

  // Mollie sends the payer back here (?returned=1) - check the payment straight away, once.
  const returnedFromPayment = searchParams.get("returned") === "1";
  const autoCheckedRef = useRef(false);
  useEffect(() => {
    if (!returnedFromPayment || !urlPartnerId || autoCheckedRef.current) return;
    autoCheckedRef.current = true;
    handleVerifyPayment();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [returnedFromPayment, urlPartnerId]);

  // Handle Step 6 Handover
  const handleHandover = async () => {
    setErrorMessage("");
    try {
      const res = await handoverMutation.mutateAsync({ email: handoverEmail.trim() || undefined });
      setHandoverData(res);
      setSuccessNotice(res?.message || "Handover invite credentials generated!");
    } catch (err) {
      setErrorMessage(err.data?.message || err.message || "Handover generation failed");
    }
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  // Incomplete drafts list view
  const incompleteDrafts = draftsData?.drafts || [];
  // Don't render the form until we know whether drafts exist - otherwise it
  // flashes first and then gets replaced by the draft list (losing typing).
  const draftsReady = !draftsLoading || skipDrafts || !!partnerId;
  const [draftSearch, setDraftSearch] = useState("");
  const [showAllDrafts, setShowAllDrafts] = useState(false);
  const draftQuery = draftSearch.trim().toLowerCase();
  const filteredDrafts = draftQuery
    ? incompleteDrafts.filter((d) => `${d.name} ${d.email}`.toLowerCase().includes(draftQuery))
    : incompleteDrafts;
  const visibleDrafts = showAllDrafts || draftQuery ? filteredDrafts : filteredDrafts.slice(0, 15);

  return (
    <>
      {/* Same sticky page header every other admin page uses. */}
      <PageHeader
        title="Assisted onboarding"
        description="Onboard a business on its behalf: Quick Add, details, first Gift, joint review, payment and Go Live. Autosaves and resumes at the exact step."
        actions={
          <div className="flex items-center gap-3">
            {saveStatus === "saving" && (
              <span className="flex items-center gap-1.5 text-xs text-muted-fg animate-pulse">
                <RefreshCw className="size-3 animate-spin text-primary" /> Autosaving…
              </span>
            )}
            {saveStatus === "saved" && (
              <span className="flex items-center gap-1.5 text-xs text-success">
                <Check className="size-3" /> Draft saved
              </span>
            )}
            {saveStatus === "error" && (
              <span className="flex items-center gap-1.5 text-xs text-destructive">
                <AlertCircle className="size-3" /> Autosave failed
              </span>
            )}
            {partnerId && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  resetForm();
                  setPartnerId(null);
                  setSkipDrafts(false);
                  navigateToStep(1, null);
                }}
                className="text-xs cursor-pointer"
              >
                Switch Draft / All Drafts
              </Button>
            )}
            <Link href={basePath}>
              <Button variant="outline" size="sm" className="text-xs cursor-pointer">
                <ArrowLeft className="mr-1 size-3.5" /> Business reviews
              </Button>
            </Link>
          </div>
        }
      />

      <div className="space-y-6 p-6 pb-24">
      {/* Draft Selection Modal / Drawer if drafts exist and none selected */}
      {!draftsReady && (
        <div className="p-8 text-center text-xs text-muted-fg">Loading drafts…</div>
      )}

      {draftsReady && !skipDrafts && !partnerId && incompleteDrafts.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-base font-semibold text-charcoal flex items-center gap-2">
                <Clock className="size-4 text-gold" /> Incomplete Drafts ({incompleteDrafts.length})
              </h2>
              <p className="text-xs text-muted-fg mt-1">
                Resume an in-progress draft at its exact step, or skip incomplete drafts to start a new business.
              </p>
            </div>
            <Button
              onClick={() => { resetForm(); setSkipDrafts(true); }}
              className="bg-gold text-black hover:bg-gold-hover cursor-pointer font-medium text-xs"
            >
              <Plus className="mr-1.5 size-3.5" /> Start New Business
            </Button>
          </div>

          <Input
            value={draftSearch}
            onChange={(e) => setDraftSearch(e.target.value)}
            placeholder="Search drafts by business name or email…"
            className="h-8 text-xs"
            aria-label="Search drafts"
          />

          <div className="divide-y divide-border border rounded-lg overflow-hidden bg-background">
            {visibleDrafts.map((d) => (
              <div
                key={d.id}
                className="p-4 flex items-center justify-between hover:bg-surface-muted transition-colors"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-sm text-charcoal">{d.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-medium border ${
                        ONBOARDING_STATUS_STYLE[d.onboarding_status] || "bg-muted text-muted-fg"
                      }`}
                    >
                      {ONBOARDING_STATUS_LABEL[d.onboarding_status] || d.onboarding_status}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-primary/10 text-primary border border-primary/20">
                      Step {d.currentStep}: {STEPS[d.currentStep - 1]?.title}
                    </span>
                  </div>
                  <p className="text-xs text-muted-fg">
                    {d.email} · Location: {d.location?.name || "None"} · Created {formatDate(d.created_at)}
                  </p>
                </div>

                <Button
                  size="sm"
                  onClick={() => {
                    resetForm();
                    setPartnerId(d.id);
                    setSkipDrafts(true);
                    navigateToStep(d.currentStep, d.id);
                  }}
                  className="bg-charcoal text-white hover:bg-black cursor-pointer text-xs"
                >
                  Resume Step {d.currentStep} <ArrowRight className="ml-1 size-3.5" />
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {draftsReady && !skipDrafts && !partnerId && !draftQuery && filteredDrafts.length > visibleDrafts.length && (
        <div className="text-center">
          <Button variant="outline" size="sm" className="text-xs cursor-pointer" onClick={() => setShowAllDrafts(true)}>
            Show all {filteredDrafts.length} drafts
          </Button>
        </div>
      )}

      {/* Stepper Navigation */}
      {draftsReady && (skipDrafts || partnerId || incompleteDrafts.length === 0) && (
        <div className="rounded-xl border border-border bg-surface p-4 shadow-sm">
          <div className="grid grid-cols-2 md:grid-cols-6 gap-2">
            {STEPS.map((s) => {
              const Icon = s.icon;
              const isCurrent = activeStep === s.id;
              const isPassed = activeStep > s.id;
              return (
                <button
                  key={s.id}
                  onClick={() => partnerId && navigateToStep(s.id)}
                  disabled={!partnerId && s.id > 1}
                  className={`flex flex-col items-start p-2.5 rounded-lg border text-left transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
                    isCurrent
                      ? "border-primary bg-primary/5 shadow-xs"
                      : isPassed
                      ? "border-success/30 bg-success/5 hover:bg-success/10"
                      : "border-border hover:bg-surface-muted"
                  }`}
                >
                  <div className="flex items-center gap-1.5 w-full justify-between">
                    <span
                      className={`size-6 rounded-full flex items-center justify-center text-xs font-semibold ${
                        isCurrent
                          ? "bg-primary text-white"
                          : isPassed
                          ? "bg-success text-white"
                          : "bg-surface-muted text-muted-fg border border-border"
                      }`}
                    >
                      {isPassed ? <Check className="size-3.5" /> : s.id}
                    </span>
                    <Icon
                      className={`size-4 ${
                        isCurrent ? "text-primary" : isPassed ? "text-success" : "text-muted-fg"
                      }`}
                    />
                  </div>
                  <span className="font-medium text-xs text-charcoal mt-1.5 truncate w-full">
                    {s.title}
                  </span>
                  <span className="text-[10px] text-muted-fg truncate w-full">{s.desc}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Feedback alerts */}
      {errorMessage && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3.5 text-xs text-destructive flex items-center gap-2">
          <AlertCircle className="size-4 shrink-0" />
          <span className="flex-1">{errorMessage}</span>
          {existingDraftId && (
            <Button
              size="sm"
              variant="outline"
              className="cursor-pointer text-xs h-7"
              onClick={() => {
                setPartnerId(existingDraftId);
                setSkipDrafts(true);
                setExistingDraftId(null);
                setErrorMessage("");
                const params = new URLSearchParams({ partnerId: existingDraftId });
                router.replace(`${basePath}/assisted?${params.toString()}`);
              }}
            >
              Resume that draft
            </Button>
          )}
        </div>
      )}

      {successNotice && (
        <div className="rounded-lg border border-success/30 bg-success/10 p-3.5 text-xs text-success flex items-center gap-2">
          <CheckCircle2 className="size-4 shrink-0" />
          <span>{successNotice}</span>
        </div>
      )}

      {/* WIZARD CONTENT BY STEP */}
      {draftsReady && (skipDrafts || partnerId || incompleteDrafts.length === 0) && (
        <div className="rounded-xl border border-border bg-surface p-6 shadow-sm space-y-6">
          {/* STEP 1: Quick Add Business & Contact */}
          {activeStep === 1 && (
            <form onSubmit={handleStep1Submit} className="space-y-4">
              <div className="border-b border-border pb-3">
                <h2 className="text-base font-semibold text-charcoal flex items-center gap-2">
                  <Building2 className="size-4 text-gold" /> Step 1: Quick Add Business & Contact
                </h2>
                <p className="text-xs text-muted-fg mt-0.5">
                  Initial partner registration with business details and primary contact information.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="biz-name">Business Name *</Label>
                  <Input
                    id="biz-name"
                    value={businessName}
                    onChange={(e) => {
                      setBusinessName(e.target.value);
                      triggerAutosave();
                    }}
                    placeholder="e.g. Café De Hoek"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="biz-email">Contact / Owner Email *</Label>
                  <Input
                    id="biz-email"
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      triggerAutosave();
                    }}
                    placeholder="owner@example.com"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="biz-contact">Contact Person</Label>
                  <Input
                    id="biz-contact"
                    value={contactName}
                    onChange={(e) => {
                      setContactName(e.target.value);
                      triggerAutosave();
                    }}
                    placeholder="Owner / manager name"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="biz-phone">Contact Phone</Label>
                  <Input
                    id="biz-phone"
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      triggerAutosave();
                    }}
                    placeholder="+31 6 12345678"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="biz-cat">Category *</Label>
                  <Select
                    value={category}
                    onValueChange={(val) => {
                      if (!val) return;
                      setCategory(val);
                      triggerAutosave();
                    }}
                  >
                    <SelectTrigger id="biz-cat">
                      <SelectValue placeholder="Select category" />
                    </SelectTrigger>
                    <SelectContent>
                      {(options?.locationCategories ?? []).map((c) => (
                        <SelectItem key={c.id} value={c.name}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="biz-locale">Primary Language</Label>
                  <Select
                    value={locale}
                    onValueChange={(val) => {
                      if (!val) return;
                      setLocale(val);
                      triggerAutosave();
                    }}
                  >
                    <SelectTrigger id="biz-locale">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="nl">Nederlands (NL)</SelectItem>
                      <SelectItem value="en">English (EN)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-border">
                <Button
                  type="submit"
                  disabled={saveDraftMutation.isPending}
                  className="bg-charcoal text-white hover:bg-black cursor-pointer text-xs"
                >
                  Save & Next: Details <ArrowRight className="ml-1 size-3.5" />
                </Button>
              </div>
            </form>
          )}

          {/* STEP 2: Account & Location Details */}
          {activeStep === 2 && (
            <form onSubmit={handleStep2Submit} className="space-y-4">
              <div className="border-b border-border pb-3">
                <h2 className="text-base font-semibold text-charcoal flex items-center gap-2">
                  <FileCheck2 className="size-4 text-gold" /> Step 2: Account & Location Details
                </h2>
                <p className="text-xs text-muted-fg mt-0.5">
                  Physical location address, geocoded map coordinates, website, and bilingual descriptions.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5 md:col-span-2">
                  <Label>Address & Coordinates Search (Geocoding Map) *</Label>
                  <GiveReGeocodePicker
                    initialAddress={address}
                    currentCoordinates={coordinates}
                    onCommit={(picked, addressText) => {
                      // The picker hands back the chosen {lat,lng} plus the address text in its box.
                      if (picked && Number.isFinite(picked.lat) && Number.isFinite(picked.lng)) {
                        setCoordinates({ lat: picked.lat, lng: picked.lng });
                      }
                      if (addressText?.trim()) setAddress(addressText.trim());
                      triggerAutosave();
                    }}
                    committing={false}
                  />
                  <div className="flex items-center gap-4 text-xs text-muted-fg mt-1">
                    <span>
                      Address: <strong className="text-charcoal">{address || "None selected"}</strong>
                    </span>
                    <span>
                      Coordinates:{" "}
                      <strong className="text-charcoal">
                        {coordinates ? `${coordinates.lat?.toFixed(4)}, ${coordinates.lng?.toFixed(4)}` : "None"}
                      </strong>
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5 md:col-span-2">
                  <Label htmlFor="loc-kvk">KVK number *</Label>
                  <Input
                    id="loc-kvk"
                    inputMode="numeric"
                    maxLength={8}
                    value={kvkNumber}
                    onChange={(e) => {
                      setKvkNumber(e.target.value.replace(/\D/g, ""));
                      triggerAutosave();
                    }}
                    placeholder="8 digits"
                  />
                </div>

                <div className="space-y-1.5 md:col-span-2">
                  <Label htmlFor="loc-website">Website</Label>
                  <Input
                    id="loc-website"
                    value={website}
                    onChange={(e) => {
                      setWebsite(e.target.value);
                      triggerAutosave();
                    }}
                    placeholder="https://example.com"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="loc-desc-nl">Dutch Description (NL) *</Label>
                  <Textarea
                    id="loc-desc-nl"
                    rows={3}
                    value={descNl}
                    onChange={(e) => {
                      setDescNl(e.target.value);
                      triggerAutosave();
                    }}
                    placeholder="Beschrijf de winkel / het restaurant in het Nederlands…"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="loc-desc-en">English Description (EN) *</Label>
                  <Textarea
                    id="loc-desc-en"
                    rows={3}
                    value={descEn}
                    onChange={(e) => {
                      setDescEn(e.target.value);
                      triggerAutosave();
                    }}
                    placeholder="Describe the business in English…"
                    required
                  />
                </div>
              </div>

              <div className="flex justify-between items-center pt-4 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => navigateToStep(1)}
                  className="cursor-pointer text-xs"
                >
                  <ArrowLeft className="mr-1 size-3.5" /> Back
                </Button>
                <Button
                  type="submit"
                  disabled={saveDraftMutation.isPending}
                  className="bg-charcoal text-white hover:bg-black cursor-pointer text-xs"
                >
                  Save & Next: First Gift <ArrowRight className="ml-1 size-3.5" />
                </Button>
              </div>
            </form>
          )}

          {/* STEP 3: First Gift & Payout Details */}
          {activeStep === 3 && (
            <form onSubmit={handleStep3Submit} className="space-y-4">
              <div className="border-b border-border pb-3">
                <h2 className="text-base font-semibold text-charcoal flex items-center gap-2">
                  <Gift className="size-4 text-gold" /> Step 3: First Gift & Payout Details
                </h2>
                <p className="text-xs text-muted-fg mt-0.5">
                  Create the initial onboarding gift card or voucher, plus bank account details for merchant redemption payouts.
                </p>
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="gift-title-nl">Gift Title (NL) *</Label>
                    <Input
                      id="gift-title-nl"
                      value={giftTitleNl}
                      onChange={(e) => {
                        setGiftTitleNl(e.target.value);
                        triggerAutosave();
                      }}
                      placeholder="bijv. 3-Gangen Diner"
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="gift-title-en">Gift Title (EN) *</Label>
                    <Input
                      id="gift-title-en"
                      value={giftTitleEn}
                      onChange={(e) => {
                        setGiftTitleEn(e.target.value);
                        triggerAutosave();
                      }}
                      placeholder="e.g. 3-Course Dinner"
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="gift-cat">Gift Category *</Label>
                    <Select
                      value={giftCategory}
                      onValueChange={(val) => {
                        // Radix can report "" from its hidden native select (form reset / translation); never clear a choice that way.
                        if (!val || !(options?.giftCategories ?? []).includes(val)) return;
                        setGiftCategory(val);
                        triggerAutosave();
                      }}
                    >
                      <SelectTrigger id="gift-cat">
                        <SelectValue placeholder="Select category" />
                      </SelectTrigger>
                      <SelectContent>
                        {(options?.giftCategories ?? []).map((slug) => (
                          <SelectItem key={slug} value={slug}>
                            {giftCategoryLabel(slug)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="gift-type">Gift Type</Label>
                    <Select
                      value={giftType}
                      onValueChange={(val) => {
                        if (val !== "value" && val !== "offer") return;
                        setGiftType(val);
                        triggerAutosave();
                      }}
                    >
                      <SelectTrigger id="gift-type">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="value">Choice</SelectItem>
                        <SelectItem value="offer">Surprise</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="gift-price">Price (€ Euros) *</Label>
                    <Input
                      id="gift-price"
                      type="number"
                      step="0.01"
                      min="0"
                      value={priceCents > 0 ? (priceCents / 100).toString() : ""}
                      onChange={(e) => {
                        setPriceCents(Math.round(parseFloat(e.target.value || "0") * 100));
                        triggerAutosave();
                      }}
                      placeholder="0.00"
                      required
                    />
                  </div>

                  {giftType === "value" && (
                    <div className="space-y-1.5">
                      <Label htmlFor="gift-val">Voucher Value *</Label>
                      <Select
                        value={valueCents > 0 ? String(valueCents) : ""}
                        onValueChange={(val) => {
                          const v = parseInt(val, 10);
                          if (!Number.isFinite(v) || v <= 0) return;
                          setValueCents(v);
                          if (priceCents <= 0) setPriceCents(v);
                          triggerAutosave();
                        }}
                      >
                        <SelectTrigger id="gift-val">
                          <SelectValue placeholder="Select value" />
                        </SelectTrigger>
                        <SelectContent>
                          {(options?.valueDenominationsCents ?? []).map((c) => (
                            <SelectItem key={c} value={String(c)}>
                              {formatEuro(c)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label htmlFor="gift-validity">Validity</Label>
                    <Select
                      value={String(validityDays)}
                      onValueChange={(v) => { if (!GIFT_VALIDITY_OPTIONS.some((o) => String(o.days) === v)) return; setValidityDays(Number(v)); triggerAutosave(); }}
                    >
                      <SelectTrigger id="gift-validity" data-testid="gift-validity">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(GIFT_VALIDITY_OPTIONS.some((o) => o.days === validityDays) ? GIFT_VALIDITY_OPTIONS : [...GIFT_VALIDITY_OPTIONS, { months: null, days: validityDays }]).map((o) => (
                          <SelectItem key={o.days} value={String(o.days)}>{validityLabel(o.days)}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="gift-cond-nl">Conditions / Terms (NL)</Label>
                    <Input
                      id="gift-cond-nl"
                      value={conditionsNl}
                      onChange={(e) => {
                        setConditionsNl(e.target.value);
                        triggerAutosave();
                      }}
                      placeholder="Geldig van dinsdag t/m zondag"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="gift-cond-en">Conditions / Terms (EN)</Label>
                    <Input
                      id="gift-cond-en"
                      value={conditionsEn}
                      onChange={(e) => {
                        setConditionsEn(e.target.value);
                        triggerAutosave();
                      }}
                      placeholder="Valid Tuesday through Sunday"
                    />
                  </div>
                </div>

                <UsageContactSection
                  methods={usageMethods}
                  shared={usageShared}
                  byMethod={usageByMethod}
                  perMethod={usagePerMethod}
                  instrNl={usageInstrNl}
                  instrEn={usageInstrEn}
                  phone={phone}
                  onChange={(patch) => {
                    if (patch.methods !== undefined) setUsageMethods(patch.methods);
                    if (patch.shared !== undefined) setUsageShared(patch.shared);
                    if (patch.byMethod !== undefined) setUsageByMethod(patch.byMethod);
                    if (patch.perMethod !== undefined) setUsagePerMethod(patch.perMethod);
                    if (patch.instrNl !== undefined) setUsageInstrNl(patch.instrNl);
                    if (patch.instrEn !== undefined) setUsageInstrEn(patch.instrEn);
                    triggerAutosave();
                  }}
                />

                {/* Bank / Payout Details Section */}
                <div className="rounded-lg border border-border p-4 bg-background space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-fg">
                    Merchant Payout Details (Required for Go Live)
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="po-holder" className="text-xs">Account Holder Name *</Label>
                      <Input
                        id="po-holder"
                        value={accountHolder}
                        onChange={(e) => {
                          setAccountHolder(e.target.value);
                          triggerAutosave();
                        }}
                        placeholder="Café De Hoek B.V."
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="po-iban" className="text-xs">IBAN *</Label>
                      <Input
                        id="po-iban"
                        value={iban}
                        onChange={(e) => {
                          setIban(e.target.value);
                          triggerAutosave();
                        }}
                        placeholder="NL91ABNA0417164300"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="po-bank" className="text-xs">Bank Name</Label>
                      <Input
                        id="po-bank"
                        value={bankName}
                        onChange={(e) => {
                          setBankName(e.target.value);
                          triggerAutosave();
                        }}
                        placeholder="ABN AMRO"
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex justify-between items-center pt-4 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => navigateToStep(2)}
                  className="cursor-pointer text-xs"
                >
                  <ArrowLeft className="mr-1 size-3.5" /> Back
                </Button>
                <Button
                  type="submit"
                  disabled={saveDraftMutation.isPending}
                  className="bg-charcoal text-white hover:bg-black cursor-pointer text-xs"
                >
                  Save & Next: Joint Review <ArrowRight className="ml-1 size-3.5" />
                </Button>
              </div>
            </form>
          )}

          {/* STEP 4: Joint Review & Verification */}
          {activeStep === 4 && (
            <div className="space-y-6">
              <div className="border-b border-border pb-3">
                <h2 className="text-base font-semibold text-charcoal flex items-center gap-2">
                  <ShieldCheck className="size-4 text-gold" /> Step 4: Joint Review & Approval
                </h2>
                <p className="text-xs text-muted-fg mt-0.5">
                  Review complete application with the merchant. Admin verifies business identity and approves to advance to payment.
                </p>
              </div>

              {/* Side-by-side snapshot comparison cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Business summary card */}
                <div className="rounded-lg border border-border bg-background p-4 space-y-2">
                  <div className="flex items-center justify-between border-b pb-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-fg">
                      Business & Location
                    </h3>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => navigateToStep(2)}
                      className="text-xs h-6 px-2 text-primary cursor-pointer"
                    >
                      Edit
                    </Button>
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted-fg">Business Name:</span>
                      <span className="font-medium text-charcoal">{businessName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-fg">Email:</span>
                      <span className="font-medium text-charcoal">{email}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-fg">Phone:</span>
                      <span className="font-medium text-charcoal">{phone || "—"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-fg">Category:</span>
                      <span className="font-medium text-charcoal">{category}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-fg">Address:</span>
                      <span className="font-medium text-charcoal text-right max-w-[200px]">{address}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-fg">Coordinates:</span>
                      <span className="font-medium text-charcoal">
                        {hasFiniteCoordinates(coordinates) ? "Verified Pin" : "Missing Pin"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Gift summary card */}
                <div className="rounded-lg border border-border bg-background p-4 space-y-2">
                  <div className="flex items-center justify-between border-b pb-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-fg">
                      First Gift & Payout
                    </h3>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => navigateToStep(3)}
                      className="text-xs h-6 px-2 text-primary cursor-pointer"
                    >
                      Edit
                    </Button>
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted-fg">Title (NL):</span>
                      <span className="font-medium text-charcoal">{giftTitleNl}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-fg">Title (EN):</span>
                      <span className="font-medium text-charcoal">{giftTitleEn}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-fg">Price / Value:</span>
                      <span className="font-medium text-charcoal">
                        {formatEuro(priceCents)} / {formatEuro(valueCents)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-fg">Validity:</span>
                      <span className="font-medium text-charcoal">{validityLabel(validityDays)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-fg">Bank IBAN:</span>
                      <span className="font-medium text-charcoal font-mono">{iban || "—"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-fg">Account Holder:</span>
                      <span className="font-medium text-charcoal">{accountHolder || "—"}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Verification Checklist Box */}
              <div className="rounded-lg border border-gold/40 bg-gold/5 p-4 space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-charcoal flex items-center gap-1.5">
                  <ShieldCheck className="size-4 text-gold" /> Admin Identity & Verification Checks
                </h3>
                <p className="text-xs text-muted-fg">
                  Confirm that you have verified this business contact by phone or in-person. At least one is required before approval.
                </p>

                <div className="flex flex-col sm:flex-row gap-4 pt-1">
                  <label className="flex items-center gap-2 text-xs font-medium text-charcoal cursor-pointer">
                    <Checkbox
                      checked={phoneVerified}
                      onCheckedChange={(val) => setPhoneVerified(!!val)}
                    />
                    Phone Verified
                  </label>

                  <label className="flex items-center gap-2 text-xs font-medium text-charcoal cursor-pointer">
                    <Checkbox
                      checked={inPersonVerified}
                      onCheckedChange={(val) => setInPersonVerified(!!val)}
                    />
                    In-Person Verified
                  </label>
                </div>

                <div className="space-y-1 pt-1">
                  <Label htmlFor="ver-note" className="text-xs">Verification Audit Note</Label>
                  <Input
                    id="ver-note"
                    value={verificationNote}
                    onChange={(e) => setVerificationNote(e.target.value)}
                    placeholder="e.g. In-person visit completed at business premises on Oct 9"
                    className="text-xs h-8"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-border p-4" data-testid="assisted-offer">
                <PartnerOfferPicker value={offerMonths} onChange={setOfferMonths} reason={offerReason} onReasonChange={setOfferReason} disabled={submitApproveMutation.isPending} />
              </div>

              <TranslationConfirm checked={translationsOk} onChange={setTranslationsOk} hint="Use Back to Step 3 to add or correct the NL / EN text." />

              <div className="flex justify-between items-center pt-4 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => navigateToStep(3)}
                  className="cursor-pointer text-xs"
                >
                  <ArrowLeft className="mr-1 size-3.5" /> Back
                </Button>
                <Button
                  onClick={handleStep4Approve}
                  disabled={submitApproveMutation.isPending || (!phoneVerified && !inPersonVerified) || !translationsOk}
                  className="bg-success text-white hover:bg-success/90 cursor-pointer text-xs font-medium"
                >
                  {submitApproveMutation.isPending ? "Approving…" : "Approve Application"} <ArrowRight className="ml-1 size-3.5" />
                </Button>
              </div>
            </div>
          )}

          {/* STEP 5: Subscription Payment Link & Verification */}
          {activeStep === 5 && (
            <div className="space-y-6">
              <div className="border-b border-border pb-3">
                <h2 className="text-base font-semibold text-charcoal flex items-center gap-2">
                  <CreditCard className="size-4 text-gold" /> Step 5: Subscription Payment Link & Verification
                </h2>
                <p className="text-xs text-muted-fg mt-0.5">
                  Generate a Mollie subscription checkout link for the merchant to pay (on their phone, or on this device while you&apos;re with them).
                </p>
              </div>

              {/* Status Notice */}
              <div className="rounded-lg border border-primary/20 bg-primary/5 p-4 text-xs space-y-1">
                <p className="font-semibold text-charcoal">
                  Current Status:{" "}
                  <span className="text-primary font-mono">
                    {draftData?.partner?.onboarding_status || "approved_awaiting_payment"}
                  </span>
                </p>
                <p className="text-muted-fg">
                  Approval & payment alone never make the business LIVE. Admin must confirm Go Live at Step 6.
                </p>
              </div>

              {/* Annual subscription: Standard (EUR 99 excl. VAT), or the Selected Partner offer assigned at approval. Amounts from the backend. */}
              <div className="space-y-2" data-testid="assisted-plan">
                <Label className="text-xs font-semibold uppercase tracking-wider text-muted-fg">
                  Annual subscription
                </Label>
                {selectedOffer ? (
                  <div className="p-4 rounded-lg border border-primary bg-primary/5 ring-1 ring-primary space-y-1">
                    <div className="flex justify-between items-center gap-3">
                      <span className="font-bold text-sm text-charcoal">{offerLabel(selectedOffer.free_months)}</span>
                      <span className="text-right text-sm font-bold text-charcoal">{formatEuro(selectedOffer.annual_fee_cents)} / yr excl. VAT<span className="block text-xs font-normal text-muted-fg">{formatEuro(selectedOffer.total_cents)} incl. 21% VAT</span></span>
                    </div>
                    <p className="text-xs text-muted-fg">Personal Selected Partner offer assigned at approval ({selectedOffer.benefit_percent}% benefit, Standard {formatEuro(selectedOffer.standard_fee_cents)}). Renewals keep this fee.</p>
                    <label className="flex items-start gap-2 pt-2 text-xs font-medium text-charcoal cursor-pointer">
                      <Checkbox checked={offerTermsOk} onCheckedChange={(v) => setOfferTermsOk(!!v)} data-testid="assisted-offer-terms" />
                      The business owner has read and accepts the subscription terms of this offer.
                    </label>
                  </div>
                ) : (
                  (options?.plans ?? []).map((plan) => (
                    <div key={plan.key} className="p-4 rounded-lg border border-primary bg-primary/5 ring-1 ring-primary">
                      <div className="flex justify-between items-center gap-3">
                        <span className="font-bold text-sm text-charcoal">{plan.label}</span>
                        <span className="text-right text-sm font-bold text-charcoal">{formatEuro(plan.price_cents)} / yr excl. VAT{plan.total_cents ? <span className="block text-xs font-normal text-muted-fg">{formatEuro(plan.total_cents)} incl. 21% VAT</span> : null}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Payment Link Generation */}
              <div className="rounded-lg border border-border p-4 bg-background space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-charcoal">
                      Online Payment Link (Mollie)
                    </h3>
                    <p className="text-xs text-muted-fg mt-0.5">
                      Generate a direct checkout link for the merchant to pay via iDEAL, Bancontact, or card.
                    </p>
                  </div>
                  <Button
                    onClick={handleGeneratePaymentLink}
                    disabled={paymentLinkMutation.isPending || (selectedOffer && !offerTermsOk)}
                    size="sm"
                    className="bg-charcoal text-white hover:bg-black cursor-pointer text-xs"
                  >
                    {paymentLinkMutation.isPending ? "Generating…" : "Generate Payment Link"}
                  </Button>
                </div>

                {checkoutUrl && (
                  <div className="mt-3 p-3 rounded-md bg-surface-muted border border-border space-y-2">
                    <div className="flex items-center gap-2">
                      <Input value={checkoutUrl} readOnly className="text-xs h-8 font-mono bg-white" />
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => copyToClipboard(checkoutUrl)}
                        className="cursor-pointer text-xs h-8 shrink-0"
                      >
                        {copiedLink ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
                        {copiedLink ? "Copied" : "Copy"}
                      </Button>
                      <a
                        href={checkoutUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center justify-center rounded-md border border-border bg-white px-3 py-1.5 text-xs font-medium hover:bg-surface text-charcoal"
                      >
                        Open <ExternalLink className="ml-1 size-3" />
                      </a>
                    </div>
                    <p className="text-[11px] text-muted-fg flex items-center gap-1">
                      <QrCode className="size-3 text-gold" /> The merchant can scan or open this link on their mobile device to pay.
                    </p>
                  </div>
                )}
              </div>

              {/* Payment status - only Mollie can say "paid" */}
              <div className="rounded-lg border border-success/30 bg-success/5 p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-charcoal">
                      Payment Status
                    </h3>
                    <p className="text-xs text-muted-fg mt-0.5">
                      After the merchant has paid on the link above, check the status. This asks Mollie directly - a payment can only be recognised when Mollie reports it as paid.
                    </p>
                  </div>
                  <Button
                    onClick={handleVerifyPayment}
                    disabled={verifyPaymentMutation.isPending}
                    className="bg-success text-white hover:bg-success/90 cursor-pointer text-xs shrink-0"
                  >
                    {verifyPaymentMutation.isPending ? "Checking…" : "Check Payment Status"}
                  </Button>
                </div>
              </div>

              <div className="flex justify-between items-center pt-4 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => navigateToStep(4)}
                  className="cursor-pointer text-xs"
                >
                  <ArrowLeft className="mr-1 size-3.5" /> Back
                </Button>
                <Button
                  onClick={() => navigateToStep(6)}
                  className="bg-charcoal text-white hover:bg-black cursor-pointer text-xs"
                >
                  Next: Go Live & Handover <ArrowRight className="ml-1 size-3.5" />
                </Button>
              </div>
            </div>
          )}

          {/* STEP 6: Admin Confirm Go Live & Handover */}
          {activeStep === 6 && (
            <div className="space-y-6">
              <div className="border-b border-border pb-3">
                <h2 className="text-base font-semibold text-charcoal flex items-center gap-2">
                  <Rocket className="size-4 text-gold" /> Step 6: Admin Confirm Go Live & Account Handover
                </h2>
                <p className="text-xs text-muted-fg mt-0.5">
                  Final activation gate with all 9 guards evaluated. Publish business and hand over ownership to merchant.
                </p>
              </div>

              {/* The real Confirm Go Live: the same per-guard checklist + action the
                  review-detail page uses (all 9 guards evaluated by the server). */}
              {draftData?.partner?.onboarding_status === "live" ? (
                <div className="rounded-lg border border-success/30 bg-success/10 p-5 text-center space-y-2">
                  <PartyPopper className="size-8 text-success mx-auto" />
                  <h3 className="text-sm font-semibold text-charcoal">This Business is LIVE!</h3>
                  <p className="text-xs text-muted-fg">
                    The Gift is published and the location is active. Hand the account over below if the merchant has no login yet.
                  </p>
                </div>
              ) : draftData?.partner?.onboarding_status === "paid_awaiting_activation" ? (
                reviewDetail ? (
                  <PaidAwaitingActivationPanel partnerId={urlPartnerId} data={reviewDetail} />
                ) : (
                  <div className="p-4 text-xs text-muted-fg">Loading activation checklist…</div>
                )
              ) : (
                <div className="rounded-lg border border-border bg-background p-4 text-xs text-muted-fg">
                  Go Live is only possible after payment is confirmed (current status:{" "}
                  <span className="font-mono text-charcoal">{draftData?.partner?.onboarding_status}</span>). Go back to Subscription.
                </div>
              )}

              {/* Hand Over Same Account Section */}
              <div className="rounded-lg border border-border p-5 bg-background space-y-4">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-charcoal flex items-center gap-2">
                      <UserCheck className="size-4 text-gold" /> Hand Over Same Account to Merchant
                    </h3>
                    <p className="text-xs text-muted-fg mt-0.5">
                      Send the owner a LocalGifts email with a link to set their password and take over this exact business account. Wrong address? Correct it below and send again - only the newest link works.
                    </p>
                  </div>
                  <Button
                    onClick={handleHandover}
                    disabled={handoverMutation.isPending || !!draftData?.partner?.profile_id}
                    className="bg-charcoal text-white hover:bg-black cursor-pointer text-xs"
                  >
                    {handoverMutation.isPending ? "Sending…" : draftData?.partner?.profile_id ? "Already handed over" : "Send Invite & Generate Link"}
                  </Button>
                </div>

                {!draftData?.partner?.profile_id && (
                  <div className="space-y-1.5">
                    <Label htmlFor="handover-email" className="text-xs">Owner email (the invite is sent here)</Label>
                    <Input
                      id="handover-email"
                      type="email"
                      value={handoverEmail}
                      onChange={(e) => setHandoverEmail(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                )}

                {draftData?.partner?.profile_id && (
                  <p className="text-xs text-success flex items-center gap-1.5">
                    <CheckCircle2 className="size-3.5" /> The merchant already has a login for this business.
                  </p>
                )}

                {handoverData && (
                  <div className="rounded-md border border-border p-3.5 bg-surface-muted space-y-2">
                    <p className="text-xs font-medium text-charcoal">Secure Password Setup & Claim Link:</p>
                    <div className="flex items-center gap-2">
                      <Input value={handoverData.inviteLink} readOnly className="text-xs h-8 font-mono bg-white" />
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => copyToClipboard(handoverData.inviteLink)}
                        className="cursor-pointer text-xs h-8 shrink-0"
                      >
                        {copiedLink ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
                        {copiedLink ? "Copied" : "Copy"}
                      </Button>
                    </div>
                    <p className="text-[11px] text-muted-fg">
                      Email delivery status: {handoverData.emailSent ? "Sent to " + email : "Generated (copy link to share directly in person)"}.
                    </p>
                  </div>
                )}
              </div>

              <div className="flex justify-start pt-4 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => navigateToStep(5)}
                  className="cursor-pointer text-xs"
                >
                  <ArrowLeft className="mr-1 size-3.5" /> Back to Subscription
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
      </div>
    </>
  );
}

export default function AssistedOnboardingPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-muted-fg">Loading assisted onboarding…</div>}>
      <AssistedOnboardingWizard />
    </Suspense>
  );
}
