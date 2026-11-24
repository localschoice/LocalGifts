'use client';

/**
 * more.preferences (spec §9 "Notifications & language", TASK 15). Real
 * backend: TASK 8's `GET/PATCH /api/business/notification-preferences`
 * (previously unused by this frontend). PATCH is Owner-only server-side
 * (403 `owner_only` for anyone else) — toggles/selects here are disabled,
 * not hidden, for a non-Owner, matching every other Owner-only action's
 * "explain why, don't just hide" posture already established in this app.
 */
import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { PageHeader } from '@/components/shared/PageHeader';
import { FormSkeleton } from '@/components/shared/Skeletons';
import { Switch } from '@/components/ui/switch';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { useSession } from '@/hooks/useSession';
import { useNotificationPreferences, useUpdateNotificationPreferences } from '@/hooks/useNotificationPreferences';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

const TOGGLE_KEYS = ['sale_paid', 'gift_redeemed', 'delivery_failed', 'weekly_summary'];

const LOCALE_LABEL = { nl: 'Nederlands', en: 'English' };

// motion.dev, direct user request (2026-09-22) — shared entrance variants,
// same shape used across the rest of this app.
const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
};
const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.06 } },
};

export default function PreferencesPage() {
  const { t } = useBusinessLocalization();
  const TOGGLES = TOGGLE_KEYS.map((key) => ({
    key,
    label: t(`settings.preferences.toggle.${key}.label`, key),
    description: t(`settings.preferences.toggle.${key}.description`, ''),
  }));
  const { data: session } = useSession();
  const { data: prefs, isLoading } = useNotificationPreferences();
  const update = useUpdateNotificationPreferences();
  const [timezone, setTimezone] = useState('');
  const [saved, setSaved] = useState(false);

  // Same render-time baseline pattern as more/profile/page.js — see that
  // file's comment for why this isn't a useEffect.
  const [baselinedTimezone, setBaselinedTimezone] = useState(undefined);
  if (prefs?.timezone && prefs.timezone !== baselinedTimezone) {
    setBaselinedTimezone(prefs.timezone);
    setTimezone(prefs.timezone);
  }

  const isOwner = session?.role === 'owner';

  function toggle(key, value) {
    update.mutate(
      { [key]: value },
      { onSuccess: () => { setSaved(true); setTimeout(() => setSaved(false), 1500); } }
    );
  }

  function setLocale(locale) {
    update.mutate({ locale }, { onSuccess: () => { setSaved(true); setTimeout(() => setSaved(false), 1500); } });
  }

  function saveTimezone() {
    if (!timezone.trim()) return;
    update.mutate(
      { timezone: timezone.trim() },
      { onSuccess: () => { setSaved(true); setTimeout(() => setSaved(false), 1500); } }
    );
  }

  if (isLoading) {
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={t('settings.preferences.title', 'Notifications & language')} backHref="/business/more" />
        <FormSkeleton fields={4} />
      </div>
    );
  }

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title={t('settings.preferences.title', 'Notifications & language')} backHref="/business/more" />

      <motion.div variants={staggerContainer} initial="hidden" animate="visible" className="space-y-6 p-4">
        {!isOwner && (
          <motion.p variants={fadeUp} className="rounded-lg bg-muted p-3 text-xs text-muted-foreground">
            {t('settings.preferences.ownerOnlyNotice', 'Only the business Owner can change these settings.')}
          </motion.p>
        )}

        <motion.section variants={fadeUp} className="scroll-mt-20 space-y-2" id="notifications">
          <h2 className="text-sm font-semibold text-navy">{t('settings.preferences.notificationsHeading', 'Notifications')}</h2>
          <ul className="divide-y divide-border rounded-lg border border-border bg-card">
            {TOGGLES.map(({ key, label, description }) => (
              <li key={key} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-navy">{label}</p>
                  <p className="text-xs text-muted-foreground">{description}</p>
                </div>
                <Switch checked={prefs?.[key] ?? false} onCheckedChange={(v) => toggle(key, v)} disabled={!isOwner || update.isPending} />
              </li>
            ))}
          </ul>
        </motion.section>

        <motion.section variants={fadeUp} className="scroll-mt-20 space-y-2" id="language">
          <h2 className="text-sm font-semibold text-navy">{t('settings.preferences.languageHeading', 'Language')}</h2>
          <Select value={prefs?.locale ?? 'nl'} onValueChange={setLocale} disabled={!isOwner || update.isPending}>
            <SelectTrigger>
              <SelectValue>{(v) => LOCALE_LABEL[v] ?? v}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="nl">Nederlands</SelectItem>
              <SelectItem value="en">English</SelectItem>
            </SelectContent>
          </Select>
        </motion.section>

        <motion.section variants={fadeUp} className="space-y-2">
          <h2 className="text-sm font-semibold text-navy">{t('settings.preferences.timezoneHeading', 'Timezone')}</h2>
          <div className="flex gap-2">
            <input
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              disabled={!isOwner}
              placeholder={t('settings.preferences.timezonePlaceholder', 'Europe/Amsterdam')}
              className="flex h-9 w-full rounded-lg border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none disabled:cursor-not-allowed disabled:opacity-50"
            />
            <button
              type="button"
              onClick={saveTimezone}
              disabled={!isOwner || update.isPending || timezone === prefs?.timezone}
              className="shrink-0 rounded-lg border border-border px-3 text-xs font-semibold text-navy disabled:opacity-50"
            >
              {t('settings.preferences.save', 'Save')}
            </button>
          </div>
          <p className="text-xs text-muted-foreground">{t('settings.preferences.timezoneHint', 'IANA timezone name, e.g. Europe/Amsterdam.')}</p>
        </motion.section>

        <AnimatePresence>
          {saved && (
            <motion.p
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="text-sm text-success"
            >
              {t('settings.preferences.saved', 'Saved.')}
            </motion.p>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
