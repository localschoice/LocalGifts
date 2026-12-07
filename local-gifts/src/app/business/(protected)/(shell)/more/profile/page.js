'use client';

/**
 * more.profile (spec §9, TASK 15). Real backend: `services/
 * business.profile.service.js` — the same `locations` row LC's Business OS
 * already edits (`admin/src/components/business/LocationProfileEditor.jsx`,
 * used here only as a field-shape reference, not for reusing LC-branded
 * components, per the brief).
 *
 * ⚠️ Deliberately SCOPED to the spec §9 field list this task actually asks
 * for: name, address, contact, opening hours, website, photos. The real
 * `PATCH .../profile` endpoint accepts a much larger field set (bilingual
 * descriptions, social links, coordinates, 8 discover-filter tag arrays,
 * a separate special-dates sub-resource) that mirrors LC's own full
 * location editor — building that entire surface here would be a second
 * full task on its own, not this one's ask (per the brief's own "if
 * something is clearly bigger than expected, say so" instruction).
 * Category/city are shown read-only (`location.main_category?.name`,
 * `location.city_detail?.name`) — editing them needs a category/area/city
 * picker this task didn't build.
 *
 * ⚠️ 2026-09-07, direct user bug fix (Phase 8 follow-up): `description_nl`/
 * `description_en` ADDED here — TASK 35's `submitForReview` (`business.
 * onboarding.service.js:validateLocationForOnboarding`) requires both
 * non-empty before a self-registered business can submit, but this page
 * (written by the earlier, narrower TASK 15) never exposed either field —
 * a self-registering merchant had no real way to satisfy that requirement
 * at all, since "Complete your business profile" (OnboardingStatusScreen.jsx)
 * links straight here. The backend already accepted both fields on this
 * exact endpoint (`business.profile.service.js`'s own writable-fields list)
 * — this is purely the missing frontend field, not a backend change.
 *
 * ⚠️ 2026-09-07, direct user request: Address swapped from a plain text
 * `<Input>` to the SAME `AddressMapPicker` self-registration already uses
 * (src/components/shared/AddressMapPicker.jsx) — prefilled with the
 * location's existing address + `coordinates` (if any), so a business can
 * see and correct their pin after registration, not just at signup.
 * `coordinates` is included in the save payload — genuinely NOT saved
 * before this fix (the old plain-text field never touched that column at
 * all, confirmed by reading `save()`'s payload directly). One deliberate
 * guard, matching the picker's own established behavior (typing invalidates
 * the current pick, clearing lat/lng to null until a real selection is
 * made — same component, same rule as sign-up): `coordinates` is only
 * INCLUDED in the save payload when a real, confirmed point exists
 * (lat/lng both non-null) — if the merchant types a new search query but
 * never finishes picking a result/map-click/drag, `coordinates` is simply
 * omitted from the request rather than overwritten with `null`, so a
 * half-finished edit can never wipe out a previously-good pin. The address
 * TEXT can still save on its own either way (same acceptance of
 * "best-effort" address/coordinate agreement the sign-up form's own schema
 * already allows — `lat`/`lng` are nullable there too).
 *
 * ⚠️ 2026-09-07, direct user request/fix: Category is now genuinely
 * editable — a real Select reading the same active-categories list
 * (`GET /api/categories`) the sign-up form already uses, writing to the
 * same free-text `locations.category` column (added to this endpoint's
 * writable-fields list, `business.profile.service.js`). Contact email
 * went the OPPOSITE direction — read-only, shown as plain text (not an
 * `<Input>`), matching this app's own established "an account's login
 * email isn't edited from a business-facing form" posture elsewhere
 * (Account Details' own email row). Still prefilled from the account's
 * login email when the location has none on file yet (see
 * `toFormDefaults`'s own doc comment) and still saved once the merchant
 * hits Save (via `contact.phone`'s own sibling field) — just never
 * user-editable through this screen.
 *
 * Opening hours shape (`{ monday: "09:00-17:00", ... }`, one uniform time
 * range across whichever days are open) matches LC's own existing
 * `LocationProfileEditor.jsx` exactly, not invented fresh — same real
 * `locations.opening_hours` jsonb column, same shape expected on write.
 *
 * "Preview and save" (the spec row's own wording) — this form always
 * shows the currently-saved values (no separate preview state); Save
 * commits directly, matching every other real form in this app (Gift
 * wizard's Preview step is the one place an actual staged/committed split
 * exists, because THAT flow needs to support Draft vs Publish — a plain
 * profile edit has no such distinction).
 */
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'motion/react';
import { PageHeader } from '@/components/shared/PageHeader';
import { BusinessLogoCard } from '@/components/business/BusinessLogoCard';
import { FormSkeleton } from '@/components/shared/Skeletons';
import { GateErrorNotice } from '@/components/shared/GateErrorNotice';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { AddressMapPicker } from '@/components/shared/AddressMapPicker';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useProfile, useUpdateProfile, useUploadProfileImage, useSetCoverImage, useDeleteProfileImage } from '@/hooks/useProfile';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useBusinessSession } from '@/hooks/useBusinessSession';
import { resolveNextOnboardingStep } from '@/lib/auth/onboardingRoute';
import { formatPhoneInput } from '@/lib/phone';
import { normalizeWebsite } from '@/lib/websiteUrl';
import { normalizeSocialLink } from '@/lib/storeLinks';
import { toast } from 'sonner';
import Link from 'next/link';
import { X, Star, Upload, AlertCircle, ArrowRight, Building2, AlignLeft, CheckCircle2, ChevronRight, Clock, Image as ImageIcon, Lock, Check } from 'lucide-react';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

// motion.dev, direct user request (2026-09-22) — shared entrance variants,
// same shape used across the rest of this app.
const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
};
const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.07 } },
};

function parseOpeningHours(oh) {
  const openDays = WEEKDAYS.filter((d) => oh?.[d] && String(oh[d]).trim().toLowerCase() !== 'closed');
  if (openDays.length === 0) return { days: [], start: '09:00', end: '17:00' };
  const match = String(oh[openDays[0]]).match(/(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})/);
  return { days: openDays, start: match ? match[1] : '09:00', end: match ? match[2] : '17:00' };
}

// 2026-09-07, direct user bug fix: `contact_email` was never populated by
// self-registration (`business.auth.service.js:registerBusiness` only ever
// wrote `contact: { phone }`, confirmed by reading it directly) — not a UI
// bug, a genuine gap in what gets stored at signup. `accountEmail` (the
// owner's own login email, always real since it's the account that's
// signed in) is used as a sensible starting value ONLY when the location
// itself has no contact email on file yet — purely a display default, not
// written anywhere until the merchant actually hits Save.
function toFormDefaults(loc, accountEmail) {
  return {
    name: loc?.name ?? '',
    kvk_number: loc?.kvk_number ?? '',
    address: loc?.address ?? '',
    lat: loc?.coordinates?.lat ?? null,
    lng: loc?.coordinates?.lng ?? null,
    website: loc?.website ?? '',
    // Store Page Social & Website Links V1.1 (7 Dec 2026): optional, reuses locations.social_links
    instagram: loc?.social_links?.instagram ?? '',
    facebook: loc?.social_links?.facebook ?? '',
    contact_phone: loc?.contact?.phone ?? '',
    contact_email: loc?.contact?.email ?? accountEmail ?? '',
    description_nl: loc?.description_nl ?? '',
    description_en: loc?.description_en ?? '',
  };
}

export default function ProfilePage() {
  const { t } = useBusinessLocalization();
  const WEEKDAY_LABEL = {
    monday: t('settings.profile.weekday.monday', 'Mon'),
    tuesday: t('settings.profile.weekday.tuesday', 'Tue'),
    wednesday: t('settings.profile.weekday.wednesday', 'Wed'),
    thursday: t('settings.profile.weekday.thursday', 'Thu'),
    friday: t('settings.profile.weekday.friday', 'Fri'),
    saturday: t('settings.profile.weekday.saturday', 'Sat'),
    sunday: t('settings.profile.weekday.sunday', 'Sun'),
  };
  const { locationId } = useCurrentLocation();
  const { data: location, isLoading, error } = useProfile(locationId);
  const updateProfile = useUpdateProfile(locationId);
  const queryClient = useQueryClient();
  const router = useRouter();
  const uploadImage = useUploadProfileImage(locationId);
  const setCoverImage = useSetCoverImage(locationId);
  const deleteImage = useDeleteProfileImage(locationId);
  const { user } = useAuth();

  // Business Onboarding (Track 03, TASK 2) — material-field lock (task 2d).
  // Reuses the backend's own field list (business.onboarding.service.js:
  // MATERIAL_LOCATION_FIELDS, surfaced via GET /api/business/me) rather than
  // hardcoding a second list here — if the backend ever changes what's
  // material, this reflects it with no frontend edit needed.
  const { data: businessSession } = useBusinessSession();
  // Onboarding Journey UX Refresh (2026-09-17) — this page is now reused as
  // the forced wizard's own "Business details" step for `draft`/
  // `changes_required` (see `lib/auth/onboardingRoute.js`) — the floating
  // action bar needs to know that to (a) sit flush at the real bottom of
  // the screen (no TabBar exists during onboarding to clear anymore — see
  // `(shell)/layout.js`'s own onboarding branch) and (b) read as "Save and
  // continue" rather than the ordinary "Save changes", since it really is
  // advancing a linear flow here, not just persisting an edit in place.
  const onboardingInProgress = !!businessSession?.onboarding_status && businessSession.onboarding_status !== 'live';
  const lockedLocationFields = businessSession?.locked_fields?.location ?? [];
  const isLocked = (field) => lockedLocationFields.includes(field);
  const anyFieldLocked = lockedLocationFields.length > 0;

  // Direct user bug fix — "it took me there but it didn't highlight what I
  // need to put, also I'm able to just save the data without the field it
  // wants me to fill." The 5 fields checked here are exactly what
  // `business.onboarding.service.js:validateLocationForOnboarding` requires
  // before `submitForReview` will accept a submission — mirrored here for
  // real-time, visible UX, not because Save should ever be BLOCKED by them:
  // a merchant saving a phone-number edit mid-onboarding shouldn't be
  // stopped by an unrelated missing Dutch description. The actual gate
  // stays server-side at Submit for review; this is what makes the gap
  // visible on this page itself instead of only after a failed submit.
  // Only shown pre-submission (`draft`/`changes_required`) — once
  // `in_review`+, these fields are either already complete (they had to be,
  // to reach that status) or shown read-only/locked by the section above.
  const showOnboardingRequirements = ['draft', 'changes_required'].includes(businessSession?.onboarding_status);

  const [form, setForm] = useState(toFormDefaults(null));
  const [openingDays, setOpeningDays] = useState([]);
  const [openingStart, setOpeningStart] = useState('09:00');
  const [openingEnd, setOpeningEnd] = useState('17:00');
  const [saveError, setSaveError] = useState(null);
  const [saved, setSaved] = useState(false);

  // What is waiting for Admin. The form shows that, not the live value: otherwise a merchant coming back would see their edit gone, and
  // saving again would look like taking it back. Customers keep the live row until Admin accepts.
  const pendingChange = location?.pending_change ?? null;
  const shownLocation = pendingChange ? { ...location, ...pendingChange.fields } : location;

  // Re-baseline the editable form from the fetched location — done during
  // render (React's own "adjusting state when a prop changes" pattern,
  // https://react.dev/learn/you-might-not-need-an-effect), not inside a
  // useEffect, so a first-fetch/location-switch update isn't a second,
  // cascading render after an initial empty-form paint.
  const [baselinedId, setBaselinedId] = useState(undefined);
  if (location && location.id !== baselinedId) {
    setBaselinedId(location.id);
    setForm(toFormDefaults(shownLocation, user?.email));
    const parsed = parseOpeningHours(shownLocation.opening_hours);
    setOpeningDays(parsed.days);
    setOpeningStart(parsed.start);
    setOpeningEnd(parsed.end);
  }

  if (isLoading || !locationId) {
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={showOnboardingRequirements ? t('settings.profile.titleOnboarding', 'Business details') : t('settings.profile.titleNormal', 'Business profile')} backHref={showOnboardingRequirements ? undefined : '/business/more'} />
        <FormSkeleton fields={5} />
      </div>
    );
  }
  if (error) {
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={showOnboardingRequirements ? t('settings.profile.titleOnboarding', 'Business details') : t('settings.profile.titleNormal', 'Business profile')} backHref={showOnboardingRequirements ? undefined : '/business/more'} />
        <GateErrorNotice error={error} />
      </div>
    );
  }

  function toggleDay(day) {
    setOpeningDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]));
  }

  // The same 5 checks, same order, as validateLocationForOnboarding — kept
  // in sync by hand (a small, stable list) rather than fetched from the
  // backend, since this needs to update live on every keystroke — PLUS one
  // real, frontend-only addition below (`coordinates`): the backend
  // validator deliberately does NOT require it (existing businesses
  // submitted before this fix have none), so this is a client-side nudge
  // only, not mirrored server-side — don't assume the two stay at parity.
  const missingFields = [
    { key: 'name', label: t('settings.profile.name', 'Business name'), missing: !form.name.trim() },
    { key: 'kvk_number', label: t('w05.profile.kvk_label', 'KVK number'), missing: !/^\d{8}$/.test(form.kvk_number) },
    { key: 'description_en', label: `${t('settings.profile.descriptions', 'Description')} (${t('settings.profile.english', 'English')})`, missing: !form.description_en.trim() },
    { key: 'description_nl', label: `${t('settings.profile.descriptions', 'Description')} (${t('settings.profile.dutch', 'Dutch')})`, missing: !form.description_nl.trim() },
    { key: 'address', label: t('settings.profile.address', 'Address'), missing: !form.address.trim() },
    // Direct user report/fix — a real, confirmed dead end found live: the
    // address TEXT can be typed and saved on its own even when the map pin
    // was never actually confirmed (see AddressMapPicker's own doc comment
    // on why coordinates aren't force-tied to the text field), so a
    // business could pass every other check here and still reach Confirm
    // Go Live with no real coordinates at all, by which point this page's
    // own material-field lock blocks fixing it themselves. Coordinates
    // aren't something a business TYPES — they only ever come from
    // actually interacting with the map (search result, tap, or drag), so
    // the message points there directly rather than saying "coordinates
    // are missing," which would mean nothing to someone who never sees a
    // "coordinates" field on this form at all.
    { key: 'coordinates', label: t('settings.profile.confirmLocationOnMap', 'Pick your exact location on the map'), missing: !(form.lat != null && form.lng != null) },
  ].filter((f) => f.missing);
  const isRequiredMissing = (key) => showOnboardingRequirements && missingFields.some((f) => f.key === key);
  // A partly typed number is never saved: the server would refuse it, and it would not satisfy the review check either.
  const kvkInvalid = form.kvk_number !== '' && !/^\d{8}$/.test(form.kvk_number);
  // #42: "restaurant.nl" is fine (saved as https://restaurant.nl); a non-address is refused before saving
  const websiteCheck = normalizeWebsite(form.website);
  // V1.1: the same Instagram / Facebook check as the server; the links are optional, an empty field removes the link
  const instagramCheck = normalizeSocialLink('instagram', form.instagram);
  const facebookCheck = normalizeSocialLink('facebook', form.facebook);

  async function save() {
    setSaveError(null);
    setSaved(false);
    if (kvkInvalid) {
      setSaveError(t('w05.validation.kvk', 'Enter your 8-digit KVK number.'));
      return;
    }
    if (websiteCheck.error) {
      setSaveError(t('w05.validation.website', 'Enter a valid website, for example restaurant.nl.'));
      return;
    }
    if (instagramCheck.error || facebookCheck.error) {
      setSaveError(instagramCheck.error ? t('settings.profile.invalid_instagram', 'Enter a valid Instagram link, for example instagram.com/yourbusiness.') : t('settings.profile.invalid_facebook', 'Enter a valid Facebook link, for example facebook.com/yourbusiness.'));
      return;
    }
    // Only sent when a link really changed, so saving another field never turns into a links change for Admin to review
    const currentSocial = shownLocation?.social_links ?? {};
    const nextSocial = { ...currentSocial };
    for (const [kind, check] of [['instagram', instagramCheck], ['facebook', facebookCheck]]) {
      if (check.value) nextSocial[kind] = check.value; else delete nextSocial[kind];
    }
    const socialChanged = ['instagram', 'facebook'].some((kind) => (currentSocial[kind] ?? null) !== (nextSocial[kind] ?? null));
    const opening_hours = {};
    openingDays.forEach((day) => {
      opening_hours[day] = `${openingStart}-${openingEnd}`;
    });
    try {
      const result = await updateProfile.mutateAsync({
        ...(pendingChange ? { pending_change_id: pendingChange.id } : {}),
        name: form.name.trim(),
        kvk_number: form.kvk_number || null,
        address: form.address.trim() || null,
        // Only included when a real, confirmed point exists — see this
        // file's own header comment for why a half-finished address edit
        // (typed a new search query, never picked a result) must not wipe
        // a previously-good pin by sending `coordinates: null`.
        ...(form.lat != null && form.lng != null ? { coordinates: { lat: form.lat, lng: form.lng } } : {}),
        website: websiteCheck.value ?? null,
        ...(socialChanged ? { social_links: nextSocial } : {}),
        // Once live the email is read-only here, and the form's fallback to the login email must not turn into a change to review.
        contact: { phone: form.contact_phone.trim() || undefined, email: (onboardingInProgress ? form.contact_email.trim() : shownLocation?.contact?.email) || undefined },
        // A4: outside onboarding, hours live on their own per-day screen (/business/more/hours); this form must not touch them.
        ...(showOnboardingRequirements ? { opening_hours } : {}),
        // NOT `|| null` — description_nl/description_en are NOT NULL
        // columns (db/migrations/003_locations_deals.sql), unlike
        // address/website above. An empty string is the correct "not
        // filled in yet" value here, matching what registerBusiness()
        // already inserts at self-registration time.
        description_nl: form.description_nl.trim(),
        description_en: form.description_en.trim(),
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
      if (result?.pending_change_request) toast.success(t('onboarding.profileChange.savedForReview', 'Saved. Your change is waiting for review. Customers see it once LocalGifts has accepted it.'));
      // Onboarding Journey UX Refresh (2026-09-17) — direct user finding:
      // the "N fields still needed" block used to sit permanently on the
      // page at all times, whether or not the merchant had even tried to
      // continue yet. Save must always still succeed (an onboarding
      // merchant saving a phone-number edit shouldn't be blocked by an
      // unrelated missing description) — but the "here's what's still
      // missing" feedback now only surfaces as a toast, triggered by
      // actually clicking Save/"Save and continue", same as every other
      // save-time error in this file (`handleFileSelect`'s own toast.error
      // below) — not a standing banner.
      if (showOnboardingRequirements && missingFields.length > 0) {
        toast.error(`${t('settings.profile.stillNeededPrefix', 'Still needed before you can submit for review:')} ${missingFields.map((f) => f.label).join(', ')}`);
      } else if (showOnboardingRequirements) {
        // Real, direct user bug fix: `resolveOnboardingTarget` now
        // deliberately allows FREELY revisiting this page once it's
        // complete (a separate fix for "I am not able to go to prev
        // step") — which means AuthGuard no longer passively redirects
        // away from here just because it's done. "Save and continue"
        // has to actually MEAN continue: explicitly push to the next
        // step rather than relying on a redirect that (correctly) no
        // longer fires.
        //
        // Real, direct user bug fix #2, found while verifying the FIRST
        // fix live: `invalidateQueries` without `await` only SCHEDULES a
        // background refetch — it doesn't block on it. `router.push`
        // right after it would land wherever we push while AuthGuard's
        // own cached session query could still hold the stale pre-save
        // `business_complete: false`, bouncing straight back here
        // (`resolveOnboardingTarget` can't tell "not complete yet" from
        // "complete, but the cache hasn't caught up"). Awaiting the
        // invalidation guarantees the fresh readiness is in cache BEFORE
        // the next route's own guard check ever runs.
        //
        // Real, direct user bug fix #3: this used to hardcode a push to
        // `/business/gifts/create/details` — correct for a genuinely
        // FIRST-time `draft` completion, but wrong whenever the Gift step
        // was ALREADY done before this save (e.g. `changes_required` sent
        // back for Business only): it forced the merchant BACK through a
        // blank Gift form to refill data that was never actually lost, a
        // real, reported dead end. `resolveNextOnboardingStep` always
        // finishes the real sequence first — if Gift genuinely still
        // needs attention too, it goes to the EXISTING Gift's own edit
        // page (never a blank one, so nothing already entered is lost or
        // duplicated); only once both are actually done does it land on
        // Review. Deliberately NOT `resolveOnboardingTarget` here — that
        // function's own `changes_required` rule always forces Review on
        // a NEUTRAL landing (so the admin's message is never silently
        // skipped), but this is a deliberate "continue" action, not a
        // neutral one — see `resolveNextOnboardingStep`'s own doc comment
        // for the full reasoning.
        await queryClient.invalidateQueries({ queryKey: ['business-session'] });
        const fresh = queryClient.getQueryData(['business-session']);
        router.push(
          resolveNextOnboardingStep({
            businessComplete: fresh?.onboarding_readiness?.business_complete ?? true,
            giftComplete: fresh?.onboarding_readiness?.gift_complete ?? false,
            giftId: fresh?.onboarding_readiness?.gift_id ?? null,
            giftCount: fresh?.onboarding_readiness?.gift_count ?? 0,
          })
        );
      }
    } catch (err) {
      // A network failure has no response; W05's error.save promises the entries are still in the form.
      setSaveError(err.response?.data?.message || (err.response ? t('w05.error.save', 'Saving failed. Your entries are still in this form. Please try again.') : t('w05.error.network', 'No connection. Check your internet connection and try again.')));
    }
  }

  async function handleFileSelect(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await uploadImage.mutateAsync(file).catch((err) => {
      toast.error(err.response?.data?.error || err.response?.data?.message || err.message || t('settings.profile.uploadError', 'Could not upload photo. Please try again.'));
    });
  }

  const images = shownLocation?.images ?? [];
  const coverUrl = images[0]; // addImage's own read-modify-write convention places the cover first — see business.profile.service.js

  return (
    <div className="flex min-h-full flex-col bg-muted/10 pb-32 sm:pb-36 w-full max-w-full overflow-x-clip">
      <PageHeader title={showOnboardingRequirements ? t('w05.profile.page_title', 'Business details') : t('settings.profile.titleNormal', 'Business profile')} backHref={showOnboardingRequirements ? undefined : '/business/more'} />

      <motion.div variants={staggerContainer} initial="hidden" animate="visible" className="space-y-6 p-4">
        {showOnboardingRequirements && (
          <motion.div variants={fadeUp} className="space-y-2">
            {/* Reaching this page takes a real session, and an unverified account cannot get one, so this is true whenever it shows. */}
            {businessSession?.onboarding_status === 'draft' && !businessSession?.onboarding_readiness?.business_complete && (
              <p className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm font-semibold text-emerald-800">
                <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                {t('w05.verify.success', 'Your email address has been verified')}
              </p>
            )}
            <h2 className="text-2xl font-extrabold leading-tight text-navy">{t('w05.profile.title', 'Complete your business page')}</h2>
            <p className="text-sm text-muted-foreground">
              {t('w05.profile.prefilled', 'Your registration details have been filled in.')}<br />
              {t('w05.profile.intro', 'Complete your business information and add photos.')}
            </p>
          </motion.div>
        )}
        {pendingChange ? (
          <motion.div variants={fadeUp} data-testid="profile-review-note" role="status" className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs font-medium text-amber-900">
            <Clock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p className="leading-relaxed">{t('onboarding.profileChange.formNote', 'This form shows your changes that are waiting for review. Customers still see your current details.')}</p>
          </motion.div>
        ) : businessSession?.onboarding_status === 'live' && (
          <motion.p variants={fadeUp} className="text-xs text-muted-foreground">{t('onboarding.profileChange.reviewHint', 'LocalGifts reviews changes here before customers see them.')}</motion.p>
        )}
        {anyFieldLocked && (
          <motion.div variants={fadeUp} className="flex items-start gap-2.5 rounded-xl border border-primary/20 bg-primary/10 p-3.5 text-xs text-primary shadow-inner">
            <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p className="leading-relaxed"><span className="font-semibold">{t('w05.approved_edit.title', 'This change requires a new review')}</span><br />{t('settings.profile.lockedNotice', 'Name, KVK number and address are locked while your application is being processed, they were part of what was approved. Everything else on this page stays editable.')}</p>
          </motion.div>
        )}

        {/* Basic Info Card */}
        <motion.section variants={fadeUp} className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <div className="flex items-center gap-2 border-b border-border/50 bg-muted/30 px-4 py-3">
            <Building2 className="size-4 text-navy" />
            <h2 className="text-sm font-semibold text-navy">{showOnboardingRequirements ? t('w05.profile.basics_title', 'Basic details') : t('settings.profile.basicInfo', 'Basic info')}</h2>
          </div>
          <div className="space-y-5 p-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-navy">
                {t('w05.profile.name_label', 'Name')} {isRequiredMissing('name') && <span className="text-destructive">*</span>}
              </label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                disabled={isLocked('name')}
                className={`h-10 bg-background text-base md:text-sm shadow-inner transition-colors ${isRequiredMissing('name') ? 'border-destructive focus-visible:ring-destructive/50' : 'focus-visible:bg-background'}`}
              />
              {isRequiredMissing('name') && <p className="text-[11px] font-medium text-destructive flex items-center gap-1"><AlertCircle className="size-3"/> {t('settings.profile.requiredForReview', 'Required for review')}</p>}
            </div>

            {/* Client message (LG_20 section 2): KVK number in Business Details. Digits only, 8 of them; material, so it locks after
                approval like name and address. Category is gone from this page: Admin chooses it per Gift during review. */}
            <div className="space-y-1.5">
              <label htmlFor="profile-kvk" className="text-xs font-semibold text-navy">
                {t('w05.profile.kvk_label', 'KVK number')} {isRequiredMissing('kvk_number') && <span className="text-destructive" aria-label={t('w05.common.required', 'Required')}>*</span>}
              </label>
              <Input
                id="profile-kvk"
                inputMode="numeric"
                maxLength={8}
                value={form.kvk_number}
                onChange={(e) => setForm({ ...form, kvk_number: e.target.value.replace(/\D/g, '') })}
                disabled={isLocked('kvk_number')}
                placeholder={t('w05.profile.kvk_placeholder', '8 digits')}
                aria-invalid={kvkInvalid || undefined}
                className={`h-10 bg-background text-base md:text-sm shadow-inner transition-colors ${kvkInvalid || isRequiredMissing('kvk_number') ? 'border-destructive focus-visible:ring-destructive/50' : 'focus-visible:bg-background'}`}
              />
              {(kvkInvalid || isRequiredMissing('kvk_number')) && <p className="text-[11px] font-medium text-destructive flex items-center gap-1"><AlertCircle className="size-3"/> {t('w05.validation.kvk', 'Enter your 8-digit KVK number.')}</p>}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-navy">
                {t('w05.profile.address_label', 'Address')} {isRequiredMissing('address') && <span className="text-destructive">*</span>}
              </label>
              <div
                className={[
                  isLocked('address') ? 'pointer-events-none opacity-60' : '',
                  isRequiredMissing('address') || isRequiredMissing('coordinates') ? 'rounded-xl outline outline-2 outline-destructive/60' : 'rounded-xl overflow-hidden shadow-inner',
                ].join(' ').trim() || undefined}
                aria-disabled={isLocked('address')}
              >
                <AddressMapPicker
                  labels={{
                    searchPlaceholder: t('w05.profile.address_placeholder', 'Find your business'),
                    searchAria: t('w05.profile.address_placeholder', 'Find your business'),
                    hint: t('auth.map.hint', 'Search above, or tap the map to set your exact location. Drag the marker to fine-tune.'),
                  }}
                  value={{ address: form.address, lat: form.lat, lng: form.lng }}
                  onChange={(next) =>
                    setForm({
                      ...form,
                      address: next.address,
                      lat: next.lat,
                      lng: next.lng,
                    })
                  }
                />
              </div>
              {isRequiredMissing('address') && <p className="text-[11px] font-medium text-destructive flex items-center gap-1"><AlertCircle className="size-3"/> {t('settings.profile.requiredForReview', 'Required for review')}</p>}
              {/* Direct user request — a distinct message from "Address" above:
                  the text can be filled in while the map pin is still
                  unconfirmed (a real, different failure mode), so this
                  points specifically at the map interaction, not the text
                  field. Only shown once the text address is otherwise fine,
                  so the two messages never stack redundantly. */}
              {!isRequiredMissing('address') && isRequiredMissing('coordinates') && (
                <p className="text-[11px] font-medium text-destructive flex items-center gap-1"><AlertCircle className="size-3"/> {t('settings.profile.confirmLocationOnMap', 'Tap the map, drag the pin, or pick a search result to confirm your exact location')}</p>
              )}
            </div>

            {/* Client doc "LG - Review" point 7 ("Incorrect City Display")
                — this separate "City:" box (previously showing
                `form.cityName`, resolved live via GET /api/geocode/
                nearest-city as the map pin moved) is REMOVED per direct
                instruction: the city is already part of the address text
                above, and this second, independently-resolved label could
                disagree with it at a boundary (confirmed real case: address
                correctly read Katwijk, this box incorrectly read Zandvoort —
                see cityResolver.service.js's own fix for the root cause).
                The underlying `city_id` this box used to merely DISPLAY is
                still resolved and saved server-side on every coordinate
                update (business.profile.service.js) — only the redundant,
                independently-wrong-prone frontend label is gone. */}

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-navy">{t('w05.profile.phone_label', 'Phone')}</label>
                <Input
                  type="tel"
                  value={form.contact_phone}
                  onChange={(e) => setForm({ ...form, contact_phone: formatPhoneInput(e.target.value) })}
                  placeholder={t('w05.profile.phone_placeholder', 'e.g. +31 6 1234 5678')}
                  className="h-10 bg-background text-base md:text-sm shadow-inner"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-navy">{t('w05.profile.email_label', 'Email')}</label>
                <div className="flex h-10 items-center rounded-md border border-border bg-muted/50 px-3 text-sm text-muted-foreground shadow-inner">
                  <span className="truncate">{form.contact_email || '—'}</span>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-navy">{t('w05.profile.website_label', 'Website')}</label>
              <Input
                value={form.website}
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                onChange={(e) => setForm({ ...form, website: e.target.value })}
                onBlur={() => { const n = normalizeWebsite(form.website); if (n.value && n.value !== form.website) setForm((f) => ({ ...f, website: n.value })); }}
                placeholder={t('w05.profile.website_placeholder', 'https://yourbusiness.com')}
                aria-invalid={!!websiteCheck.error}
                className="h-10 bg-background text-base md:text-sm shadow-inner"
                data-testid="profile-website"
              />
              {websiteCheck.error && <p className="text-xs font-medium text-destructive" data-testid="profile-website-error">{t('w05.validation.website', 'Enter a valid website, for example restaurant.nl.')}</p>}
            </div>

            {/* Store Page Social & Website Links V1.1 (7 Dec 2026): optional Instagram / Facebook links, shown with the website on the Store Page */}
            <div className="space-y-3 rounded-xl border border-border/60 bg-muted/30 p-3" data-testid="profile-store-links">
              <div>
                <p className="text-xs font-semibold text-navy">{t('settings.profile.links_title', 'Links on your Store Page')}</p>
                <p className="text-[11px] text-muted-foreground">{t('settings.profile.links_hint', 'Optional. Shown on your Store Page as icons. Leave empty to hide.')}</p>
              </div>
              {[
                ['instagram', instagramCheck, t('settings.profile.instagram_label', 'Instagram URL'), t('settings.profile.instagram_placeholder', 'instagram.com/yourbusiness'), t('settings.profile.invalid_instagram', 'Enter a valid Instagram link, for example instagram.com/yourbusiness.')],
                ['facebook', facebookCheck, t('settings.profile.facebook_label', 'Facebook URL'), t('settings.profile.facebook_placeholder', 'facebook.com/yourbusiness'), t('settings.profile.invalid_facebook', 'Enter a valid Facebook link, for example facebook.com/yourbusiness.')],
              ].map(([kind, check, label, placeholder, errorText]) => (
                <div key={kind} className="space-y-1.5">
                  <label htmlFor={`profile-${kind}`} className="text-xs font-semibold text-navy">{label}</label>
                  <Input
                    id={`profile-${kind}`}
                    value={form[kind]}
                    inputMode="url"
                    autoCapitalize="none"
                    autoCorrect="off"
                    onChange={(e) => setForm({ ...form, [kind]: e.target.value })}
                    onBlur={() => { const n = normalizeSocialLink(kind, form[kind]); if (n.value && n.value !== form[kind]) setForm((f) => ({ ...f, [kind]: n.value })); }}
                    placeholder={placeholder}
                    aria-invalid={!!check.error}
                    aria-describedby={check.error ? `profile-${kind}-error` : undefined}
                    className="h-10 bg-background text-base md:text-sm shadow-inner"
                    data-testid={`profile-${kind}`}
                  />
                  {check.error && <p id={`profile-${kind}-error`} className="text-xs font-medium text-destructive" data-testid={`profile-${kind}-error`}>{errorText}</p>}
                </div>
              ))}
            </div>
          </div>
        </motion.section>

        {/* Descriptions Card */}
        <motion.section variants={fadeUp} className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <div className="flex items-center gap-2 border-b border-border/50 bg-muted/30 px-4 py-3">
            <AlignLeft className="size-4 text-navy" />
            <h2 className="text-sm font-semibold text-navy">{showOnboardingRequirements ? t('w05.profile.descriptions_title', 'Descriptions') : t('settings.profile.descriptions', 'Descriptions')}</h2>
          </div>
          <div className="space-y-5 p-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-navy">
                {t('w05.profile.description_nl_label', 'Dutch')} {isRequiredMissing('description_nl') && <span className="text-destructive">*</span>}
              </label>
              <Textarea
                value={form.description_nl}
                onChange={(e) => setForm({ ...form, description_nl: e.target.value })}
                placeholder={t('w05.profile.description_nl_placeholder', 'Beschrijf kort wat jouw zaak bijzonder maakt. Deze tekst is zichtbaar voor klanten.')}
                rows={3}
                className={`resize-none bg-background text-base md:text-sm shadow-inner transition-colors ${isRequiredMissing('description_nl') ? 'border-destructive focus-visible:ring-destructive/50' : 'focus-visible:bg-background'}`}
              />
              {isRequiredMissing('description_nl') && (
                <p className="text-[11px] font-medium text-destructive flex items-center gap-1">
                  <AlertCircle className="size-3"/> {t('settings.profile.requiredBilingual', 'Required for review, this app is bilingual.')}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-navy">
                {t('w05.profile.description_en_label', 'English')} {isRequiredMissing('description_en') && <span className="text-destructive">*</span>}
              </label>
              <Textarea
                value={form.description_en}
                onChange={(e) => setForm({ ...form, description_en: e.target.value })}
                placeholder={t('w05.profile.description_en_placeholder', 'A short description of your business, shown to customers.')}
                rows={3}
                className={`resize-none bg-background text-base md:text-sm shadow-inner transition-colors ${isRequiredMissing('description_en') ? 'border-destructive focus-visible:ring-destructive/50' : 'focus-visible:bg-background'}`}
              />
              {isRequiredMissing('description_en') && <p className="text-[11px] font-medium text-destructive flex items-center gap-1"><AlertCircle className="size-3"/> {t('settings.profile.requiredForReview', 'Required for review')}</p>}
            </div>
          </div>
        </motion.section>

        {/* Opening Hours Card */}
        {!showOnboardingRequirements && (
          <motion.div variants={fadeUp}>
            <Link href="/business/more/hours" className="flex items-center gap-2 rounded-2xl border border-border bg-card px-4 py-3 shadow-sm" data-testid="profile-hours-link">
              <Clock className="size-4 text-navy" aria-hidden="true" />
              <span className="flex-1 text-sm font-semibold text-navy">{t('settings.profile.openingHours', 'Opening hours')}</span>
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
            </Link>
          </motion.div>
        )}
        {showOnboardingRequirements && (
        <motion.section variants={fadeUp} className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <div className="flex items-center gap-2 border-b border-border/50 bg-muted/30 px-4 py-3">
            <Clock className="size-4 text-navy" />
            <h2 className="text-sm font-semibold text-navy">{t('settings.profile.openingHours', 'Opening hours')}</h2>
          </div>
          <div className="space-y-4 p-4">
            <div className="flex flex-wrap gap-2">
              {WEEKDAYS.map((day) => {
                const isActive = openingDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleDay(day)}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-all active:scale-95 ${
                      isActive ? 'bg-navy text-white shadow-sm ring-1 ring-navy' : 'bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground border border-transparent'
                    }`}
                  >
                    {WEEKDAY_LABEL[day]}
                  </button>
                );
              })}
            </div>
            {/* motion.dev, direct user request — this row now animates open/
                closed (height+opacity) instead of popping in instantly when
                the first day is toggled on/off. */}
            <AnimatePresence initial={false}>
              {openingDays.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2, ease: 'easeOut' }}
                  className="overflow-hidden"
                >
                  <div className="flex items-center gap-3 rounded-xl border border-border/50 bg-muted/20 p-3">
                    <Input type="time" value={openingStart} onChange={(e) => setOpeningStart(e.target.value)} className="h-10 bg-background shadow-inner" />
                    <span className="text-xs font-medium text-muted-foreground">{t('settings.profile.to', 'to')}</span>
                    <Input type="time" value={openingEnd} onChange={(e) => setOpeningEnd(e.target.value)} className="h-10 bg-background shadow-inner" />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.section>
        )}

        {/* #3 (24 Nov 2026): Store Page logo, shown after Admin approval */}
        <motion.div variants={fadeUp}><BusinessLogoCard locationId={locationId} /></motion.div>

        {/* Photos Card */}
        <motion.section variants={fadeUp} className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <div className="flex items-center gap-2 border-b border-border/50 bg-muted/30 px-4 py-3">
            <ImageIcon className="size-4 text-navy" />
            <h2 className="flex-1 text-sm font-semibold text-navy">{t('w05.profile.photos_title', 'Photos')}</h2>
            {!showOnboardingRequirements && <Link href="/business/more/gallery" className="text-xs font-bold text-primary">{t('A4.gallery.manage', 'Manage photo gallery')}</Link>}
          </div>
          <div className="p-4">
            {showOnboardingRequirements && <p className="mb-3 text-xs text-muted-foreground">{t('w05.profile.photos_help', 'Show what makes your business special.')}</p>}
            <div className="grid grid-cols-3 gap-3">
              {images.map((url) => (
                <div key={url} className="group relative aspect-square overflow-hidden rounded-xl bg-muted shadow-sm">
                  {/* eslint-disable-next-line @next/next/no-img-element -- merchant-uploaded photo, not a static asset */}
                  <img src={url} alt="" className="size-full object-cover transition-transform duration-500 group-hover:scale-105" />
                  {url === coverUrl && (
                    <span className="absolute top-1.5 left-1.5 flex items-center gap-1 rounded-full bg-background/95 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-navy shadow-sm backdrop-blur-md">
                      <Star className="size-3 fill-current" /> {t('settings.profile.cover', 'Cover')}
                    </span>
                  )}
                  <div className="absolute inset-x-0 bottom-0 flex translate-y-full justify-end gap-1.5 bg-gradient-to-t from-black/60 via-black/30 to-transparent p-2 transition-transform duration-300 group-hover:translate-y-0">
                    {url !== coverUrl && (
                      <button
                        type="button"
                        title={t('settings.profile.setAsCover', 'Set as cover')}
                        onClick={() => setCoverImage.mutate(url)}
                        className="flex size-7 items-center justify-center rounded-full bg-background/95 text-navy shadow-sm transition-transform hover:scale-110"
                      >
                        <Star className="size-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      title={t('settings.profile.remove', 'Remove')}
                      onClick={() => deleteImage.mutate(url)}
                      className="flex size-7 items-center justify-center rounded-full bg-destructive/95 text-white shadow-sm transition-transform hover:scale-110"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-border/60 bg-muted/20 text-muted-foreground transition-colors hover:border-navy/30 hover:bg-muted/40 hover:text-navy">
                <Upload className="size-5" />
                <span className="text-[10px] font-semibold uppercase tracking-wider">{uploadImage.isPending ? t('settings.profile.uploading', 'Uploading…') : t('w05.profile.photo_add', 'Add photo')}</span>
                <input type="file" accept="image/*" className="hidden" onChange={handleFileSelect} disabled={uploadImage.isPending} />
              </label>
            </div>
          </div>
        </motion.section>

        <AnimatePresence>
          {saveError && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive shadow-inner"
            >
              <AlertCircle className="size-4 shrink-0" />
              {saveError}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* Floating Action Bar. Direct user report ("the button is too strict
          to the bottom") — real CSS bug: `env(safe-area-inset-bottom,
          16px)`'s fallback only kicks in if the browser doesn't recognize
          the property at all, NOT when it resolves to a real `0px` (true
          on any non-notched device/desktop browser, i.e. almost every real
          test environment) — so this button was getting ZERO extra bottom
          padding, not the intended 16px. `max()` guarantees a real
          minimum regardless of whether a device actually has a safe-area
          inset to report. */}
      {/* motion.dev, direct user request — the bar itself (not an ancestor
          of `children`, so no fixed-positioning containing-block risk —
          see AuthGuard.jsx's own comment on that exact hazard) now slides
          up on mount instead of appearing cold. */}
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: 'easeOut', delay: 0.1 }}
        className={`fixed inset-x-0 ${onboardingInProgress ? 'bottom-0' : 'bottom-[calc(57px+env(safe-area-inset-bottom))]'} z-20 flex justify-center border-t border-border/50 bg-background/80 px-4 py-4 backdrop-blur-md pb-[max(16px,env(safe-area-inset-bottom))]`}
      >
        <div className="w-full max-w-md">
          <Button
            onClick={save}
            disabled={updateProfile.isPending || !form.name.trim()}
            className="h-12 w-full rounded-xl font-bold shadow-sm transition-all hover:shadow-md active:scale-[0.98]"
          >
            {updateProfile.isPending ? t('settings.profile.saving', 'Saving…') : (
              <span className="flex items-center gap-2">
                <AnimatePresence>
                  {saved && (
                    <motion.span
                      initial={{ scale: 0, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0, opacity: 0 }}
                      transition={{ type: 'spring', stiffness: 500, damping: 20 }}
                    >
                      <Check className="size-4" />
                    </motion.span>
                  )}
                </AnimatePresence>
                {saved ? t('settings.profile.saved', 'Saved') : onboardingInProgress ? <>{t('w05.profile.submit', 'Save and continue')} <ArrowRight className="size-4" aria-hidden="true" /></> : t('settings.profile.saveChanges', 'Save changes')}
              </span>
            )}
          </Button>
          {showOnboardingRequirements && <p className="mt-2 text-center text-xs text-muted-foreground">{t('w05.profile.next', 'Next, create your first Gift.')}</p>}
        </div>
      </motion.div>
    </div>
  );
}
