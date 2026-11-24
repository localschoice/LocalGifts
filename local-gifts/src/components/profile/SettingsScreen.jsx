'use client';

/**
 * Review #14 note: the standalone Settings page no longer exists (Language is a
 * row on Profile, notifications/reminders live on Preferences) - this file now
 * only holds those moved pieces plus ToggleRow. Original header follows.
 *
 * profile.settings (spec §3, screen 034, mock 034_23_Settings.png) —
 * TASK 31, Part D. "Changes are saved automatically" (mock's own copy) —
 * every control here writes immediately, no separate Save button (unlike
 * Account Details).
 *
 * Backing store, a real investigated decision: NOT
 * `controllers/customer.preferences.controller.js` — confirmed by reading
 * it directly, that's the LC platform's own onboarding/discovery-
 * preferences system (dietary modes, cuisine, area, category), a
 * completely different shape than these two simple booleans. Piggybacking
 * on it would leak LC-specific concepts into LG, the same class of thing
 * TASK 21 deliberately avoided (not reusing LC's `getActiveLocations` for
 * Places). Built instead: a new, small, LG-specific
 * `lg_customer_settings` table (migration 134) — see that migration's own
 * doc comment for the full reasoning, including why `locale` is NOT
 * duplicated there (Language reads/writes the real, existing
 * `profiles.locale` directly via `PATCH /api/lg/me/profile`, the same
 * endpoint Account Details' Name field uses).
 *
 * Privacy choices / Privacy policy — direct user request (2026-09-21):
 * both rows now open real pages (PrivacyChoicesScreen.jsx/
 * PrivacyPolicyScreen.jsx), replacing the earlier permanent "Coming soon"
 * placeholders this project had deliberately left inert until asked to
 * build them for real.
 *
 * Marketing toggle — REMOVED (direct user question, "do we have it?",
 * 2026-09-21). Investigated before removing: `lg_customer_settings.
 * notify_marketing` is written/read by this settings CRUD endpoint and
 * nowhere else in the entire backend — no marketing-campaign/email system
 * exists that ever checks it. A toggle for a feature that doesn't exist is
 * worse than no toggle; removed here and from PrivacyChoicesScreen.jsx
 * (which had reused it). "Transactional updates" is unaffected — real
 * transactional emails ARE sent by this app regardless of this flag
 * (confirmed: `lg.delivery.service.js`/`lg.webhook.service.js`/
 * `lg.scan.service.js` never check it either, but they DO send real
 * emails) — a working feature with an inert opt-out is a different,
 * smaller gap than a feature that doesn't exist at all.
 */
import { useState, useId } from 'react';
import { motion } from 'motion/react';
import { ChevronRight } from 'lucide-react';
import { useMeQuery, useUpdateProfileMutation, useSettingsQuery, useUpdateSettingsMutation } from '@/hooks/useCustomerProfile';
import { useReminderSettingsQuery, useUpdateReminderSettings } from '@/hooks/useGiftCalendar';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetTitle } from '@/components/ui/sheet';
import { FormSkeleton } from '@/components/shared/Skeletons';
import { ErrorState } from '@/components/shared/ErrorState';
import { useLocalization } from '@/providers/LocalizationProvider';

const LANGUAGES = [
  { value: 'en', label: 'English' },
  { value: 'nl', label: 'Nederlands' },
];

// Review-doc item 7 ("Gift Calendar") — brief §5's own 5 timing options.
const REMINDER_TIMINGS = [
  { value: '1_month', labelKey: 'settings.reminders.timing.1_month', label: '1 month before' },
  { value: '2_weeks', labelKey: 'settings.reminders.timing.2_weeks', label: '2 weeks before' },
  { value: '1_week', labelKey: 'settings.reminders.timing.1_week', label: '1 week before' },
  { value: '3_days', labelKey: 'settings.reminders.timing.3_days', label: '3 days before' },
  { value: 'same_day', labelKey: 'settings.reminders.timing.same_day', label: 'Same day' },
];

// motion.dev, direct user request (2026-09-21) — same shared entrance shape
// used across the rest of the app.
const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
};

/**
 * Review #14 - the Profile redesign drops the separate Settings page: Language
 * is a row on Profile that opens this sheet, and the notification and
 * reminder controls live on the Preferences page (`NotificationSettings`
 * below). Both pieces are the original Settings code, moved here unchanged.
 */
export function LanguageSheet({ open, onOpenChange }) {
  const { t, setLocale } = useLocalization();
  const { data: me } = useMeQuery();
  const updateProfile = useUpdateProfileMutation();

  return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent aria-describedby={undefined}>
          <SheetHeader>
            <SheetTitle className="text-lg font-bold">{t('settings.language', 'Language')}</SheetTitle>
          </SheetHeader>
          <SheetBody className="space-y-1 p-4">
            {LANGUAGES.map((lang) => (
              <button
                key={lang.value}
                type="button"
                onClick={() => {
                  updateProfile.mutate({ locale: lang.value });
                  setLocale(lang.value);
                  onOpenChange(false);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${me?.locale === lang.value ? 'font-semibold text-primary' : ''}`}
              >
                {lang.label}
                {me?.locale === lang.value && <span className="text-xs">{t('settings.language.selected', 'Selected')}</span>}
              </button>
            ))}
          </SheetBody>
        </SheetContent>
      </Sheet>

  );
}

/** Language label for the current account (for the Profile row's value). */
export function languageLabel(locale) {
  return LANGUAGES.find((l) => l.value === locale)?.label ?? '';
}

/** Notifications + Gift reminders (the original Settings sections). */
export function NotificationSettings() {
  const { t } = useLocalization();
  const { data: settings, isLoading: settingsLoading, isError: settingsError } = useSettingsQuery();
  const updateSettings = useUpdateSettingsMutation();
  const { data: reminderSettings } = useReminderSettingsQuery();
  const updateReminderSettings = useUpdateReminderSettings();
  const [timingOpen, setTimingOpen] = useState(false);
  const currentTimingLabel = REMINDER_TIMINGS.find((opt) => opt.value === reminderSettings?.reminder_timing);

  if (settingsLoading) return <FormSkeleton fields={2} />;
  if (settingsError) return <ErrorState title="Could not load settings" />;

  return (
    <>
            <motion.div variants={fadeUp}>
              <h2 className="mb-2 text-sm font-semibold">{t('settings.notifications', 'Notifications')}</h2>
              <div className="rounded-2xl bg-background p-3.5 shadow-sm ring-1 ring-black/5">
                <ToggleRow
                  label={t('settings.notifications.transactional', 'Transactional updates')}
                  sub={t('settings.notifications.transactional_sub', 'Gift delivery, use and receipt updates')}
                  checked={settings?.notify_transactional ?? true}
                  onChange={(checked) => updateSettings.mutate({ notify_transactional: checked })}
                />
              </div>
            </motion.div>

            {/* Review-doc item 7 ("Gift Calendar") — brief §5: "Settings →
                Gift reminders". Timing/channel live here; per-holiday
                on/off toggles live on the Calendar page itself (closer to
                the content they control). Review #14: no calendar link in
                Profile — the Gift Calendar is reached from Give. */}
            <motion.div variants={fadeUp}>
              <h2 className="mb-2 text-sm font-semibold">{t('settings.reminders', 'Gift reminders')}</h2>
              <div className="space-y-3 rounded-2xl bg-background p-3.5 shadow-sm ring-1 ring-black/5">
                <ToggleRow
                  label={t('settings.reminders.enabled', 'Remind me of upcoming gifting moments')}
                  sub={t('settings.reminders.enabled_sub', 'Birthdays, holidays & personal dates')}
                  checked={reminderSettings?.reminders_enabled ?? true}
                  onChange={(checked) => updateReminderSettings.mutate({ reminders_enabled: checked })}
                />
                {reminderSettings?.reminders_enabled !== false && (
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-expanded={timingOpen}
                    onClick={() => setTimingOpen(true)}
                    className="flex w-full items-center justify-between border-t border-border pt-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                  >
                    <span className="text-sm">{t('settings.reminders.timing', 'Remind me')}</span>
                    <span className="flex items-center gap-1 text-sm text-muted-foreground">
                      {currentTimingLabel ? t(currentTimingLabel.labelKey, currentTimingLabel.label) : '—'} <ChevronRight className="size-4" aria-hidden="true" />
                    </span>
                  </button>
                )}
              </div>
            </motion.div>


      <Sheet open={timingOpen} onOpenChange={setTimingOpen}>
        <SheetContent aria-describedby={undefined}>
          <SheetHeader>
            <SheetTitle className="text-lg font-bold">{t('settings.reminders.timing', 'Remind me')}</SheetTitle>
          </SheetHeader>
          <SheetBody className="space-y-1 p-4">
            {REMINDER_TIMINGS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  updateReminderSettings.mutate({ reminder_timing: opt.value });
                  setTimingOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${reminderSettings?.reminder_timing === opt.value ? 'font-semibold text-primary' : ''}`}
              >
                {t(opt.labelKey, opt.label)}
                {reminderSettings?.reminder_timing === opt.value && <span className="text-xs">{t('settings.language.selected', 'Selected')}</span>}
              </button>
            ))}
          </SheetBody>
        </SheetContent>
      </Sheet>
    </>
  );
}

// Exported for PrivacyChoicesScreen.jsx — the same two real notification
// toggles are also surfaced there (communication preferences ARE a privacy
// choice), reusing this component rather than a second copy.
export function ToggleRow({ label, sub, checked, onChange }) {
  const labelId = useId();
  const descId = useId();
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <label id={labelId} className="text-sm font-medium">{label}</label>
        <p id={descId} className="text-xs text-muted-foreground">{sub}</p>
      </div>
      {/* motion.dev, direct user request — the thumb now moves with a real
          spring (was a CSS `transition-transform` translate); the track's
          own color swap stays a plain Tailwind transition (a CSS custom-
          property color like `bg-primary` can't be interpolated by
          motion's color animation, which needs a resolved rgb/hex value). */}
      <motion.button
        whileTap={{ scale: 0.95 }}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={descId}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${checked ? 'bg-primary' : 'bg-muted'}`}
      >
        <motion.span
          layout
          transition={{ type: 'spring', stiffness: 700, damping: 32 }}
          className="absolute top-0.5 size-5 rounded-full bg-white shadow"
          style={{ left: checked ? '22px' : '2px' }}
        />
      </motion.button>
    </div>
  );
}
