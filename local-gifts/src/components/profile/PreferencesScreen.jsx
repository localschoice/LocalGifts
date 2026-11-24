'use client';

/**
 * profile.preferences (UXUI pack §15, "Voorkeuren — Location, interests &
 * recommendations") — direct user request to build this for real, not as
 * inert UI: these two fields are actually read back and used —
 * `preferred_city` seeds Discover/Give/Home's default location instead of
 * the generic Haarlem fallback (useDiscover.js:useEnsureDefaultReferenceLocation),
 * and `category_slugs` biases the "Recommended for you" row toward the
 * customer's own picked interests (useDiscover.js:useDiscoverRecommendedPreview).
 *
 * Deliberately NOT backed by `controllers/customer.preferences.controller.js`
 * (confirmed by reading it directly: that's LC's own onboarding/discovery-
 * preferences system — a different shape) — a new, LG-specific
 * `lg_customer_preferences` table instead, same "don't leak LC concepts
 * into LG" precedent `lg_customer_settings` (Settings screen) already
 * established.
 *
 * "Changes are saved automatically" — same autosave posture as
 * SettingsScreen.jsx, no separate Save button.
 */
import { InterestGroups } from '@/components/onboarding/InterestGroups';
import { NotificationSettings } from './SettingsScreen';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { MapPin, Heart, Gift, Check } from 'lucide-react';
import { usePreferencesQuery, useUpdatePreferencesMutation, useHaarlemCoastCitiesQuery } from '@/hooks/useCustomerProfile';
import { useBrowsableCategories } from '@/hooks/useMainCategories';
import { PageHeader } from '@/components/customer/PageHeader';
import { FormSkeleton } from '@/components/shared/Skeletons';
import { ErrorState } from '@/components/shared/ErrorState';
import { useLocalization } from '@/providers/LocalizationProvider';

const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
};

export function PreferencesScreen() {
  const router = useRouter();
  const { t } = useLocalization();
  const { data: preferences, isLoading: prefsLoading, isError: prefsError } = usePreferencesQuery();
  const { data: cities, isLoading: citiesLoading } = useHaarlemCoastCitiesQuery();
  const { data: categories, isLoading: categoriesLoading } = useBrowsableCategories();
  const updatePreferences = useUpdatePreferencesMutation();

  const preferredCityId = preferences?.preferred_city?.id ?? null;
  const receiveSlugs = preferences?.category_slugs ?? [];
  const receiveSubIds = preferences?.receive_subcategory_ids ?? [];
  const giveSame = preferences?.give_same_as_receive !== false;
  const giveSlugs = giveSame ? receiveSlugs : preferences?.give_category_slugs ?? [];
  const giveSubIds = giveSame ? receiveSubIds : preferences?.give_subcategory_ids ?? [];

  // Changing what I receive also moves "give" while it is "same as receiving".
  function changeReceive({ slugs, subIds }) {
    updatePreferences.mutate({
      category_slugs: slugs,
      receive_subcategory_ids: subIds,
      ...(giveSame ? { give_category_slugs: slugs, give_subcategory_ids: subIds } : {}),
    });
  }

  // Editing give directly means it is no longer "same as receiving".
  function changeGive({ slugs, subIds }) {
    updatePreferences.mutate({ give_same_as_receive: false, give_category_slugs: slugs, give_subcategory_ids: subIds });
  }

  function toggleGiveSame() {
    updatePreferences.mutate(giveSame ? { give_same_as_receive: false } : { give_same_as_receive: true, give_category_slugs: receiveSlugs, give_subcategory_ids: receiveSubIds });
  }

  function selectCity(cityId) {
    // Tapping the already-selected city clears the preference (back to no
    // default) — a real "unset" affordance, not a dead-end single-select.
    updatePreferences.mutate({ preferred_city_id: cityId === preferredCityId ? null : cityId });
  }

  const isLoading = prefsLoading || citiesLoading || categoriesLoading;

  return (
    <div className="mx-auto w-full max-w-lg pb-8">
      <PageHeader onBack={() => router.back()}>
        <h1 className="text-center text-sm font-medium">{t('profile.preferences', 'Preferences')}</h1>
      </PageHeader>

      <div className="space-y-5 p-4">
        {isLoading ? (
          <FormSkeleton fields={4} />
        ) : prefsError ? (
          <ErrorState title={t('preferences.error', 'Could not load preferences')} />
        ) : (
          <motion.div
            variants={{ hidden: {}, visible: { transition: { staggerChildren: 0.06 } } }}
            initial="hidden"
            animate="visible"
            className="space-y-5"
          >
            <motion.div variants={fadeUp}>
              <h2 className="mb-1 flex items-center gap-1.5 text-sm font-semibold">
                <MapPin className="size-4 text-muted-foreground" aria-hidden="true" /> {t('preferences.location', 'Location')}
              </h2>
              <p className="mb-2 text-xs text-muted-foreground">
                {t('preferences.location_sub', 'Used as your default starting point on Discover, Give and Home.')}
              </p>
              <div className="divide-y divide-border rounded-2xl bg-background shadow-sm ring-1 ring-black/5">
                {(cities ?? []).map((city) => {
                  const isSelected = city.id === preferredCityId;
                  return (
                    <button
                      key={city.id}
                      type="button"
                      onClick={() => selectCity(city.id)}
                      className="flex w-full items-center justify-between gap-3 p-3.5 text-left text-sm transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                    >
                      <span className={isSelected ? 'font-semibold text-primary' : ''}>{city.name}</span>
                      {isSelected && <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
              {!preferredCityId && (
                <p className="mt-1.5 text-[11px] text-muted-foreground">{t('preferences.location_none', 'No preference set — using the default location.')}</p>
              )}
            </motion.div>

            {/* Review #19 - what I like to RECEIVE: the same category groups the
                onboarding uses (images + subcategories from the backend). */}
            <motion.div variants={fadeUp}>
              <h2 className="mb-1 flex items-center gap-1.5 text-sm font-semibold">
                <Heart className="size-4 text-muted-foreground" aria-hidden="true" /> {t('preferences.receive_title', 'What I love to receive')}
              </h2>
              <p className="mb-2 text-xs text-muted-foreground">{t('preferences.receive_sub', 'Shapes your "Recommended for you" picks.')}</p>
              <InterestGroups categories={categories ?? []} slugs={receiveSlugs} subIds={receiveSubIds} onChange={changeReceive} />
            </motion.div>

            {/* What I like to GIVE - "same as receiving" by default. */}
            <motion.div variants={fadeUp}>
              <h2 className="mb-1 flex items-center gap-1.5 text-sm font-semibold">
                <Gift className="size-4 text-muted-foreground" aria-hidden="true" /> {t('preferences.give_title', 'What I like to give')}
              </h2>
              <p className="mb-2 text-xs text-muted-foreground">{t('preferences.give_sub', 'Used to put the right ideas first in Give.')}</p>
              <div className="mb-2.5 flex items-center gap-3 rounded-2xl border border-border/70 bg-background p-3 shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
                <span className="min-w-0 flex-1">
                  <span id="pref-same-label" className="block text-sm font-semibold text-navy">{t('onboarding.same_title', 'Same as for me')}</span>
                  <span className="block text-xs text-muted-foreground">{giveSame ? t('onboarding.same_on', 'All choices copied.') : t('onboarding.same_off', 'Your own choices for giving.')}</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={giveSame}
                  aria-labelledby="pref-same-label"
                  onClick={toggleGiveSame}
                  className={`relative h-7 w-12 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${giveSame ? 'bg-primary' : 'bg-muted'}`}
                >
                  <span className="absolute top-0.5 size-6 rounded-full bg-white shadow transition-all" style={{ left: giveSame ? '22px' : '2px' }} />
                </button>
              </div>
              <InterestGroups categories={categories ?? []} slugs={giveSlugs} subIds={giveSubIds} onChange={changeGive} />
            </motion.div>

            {/* Review #14 - Notifications and Gift reminders live here now (the
                standalone Settings page is gone; Language is a Profile row). */}
            <motion.div variants={fadeUp}>
              <NotificationSettings />
            </motion.div>

            <motion.p variants={fadeUp} className="text-center text-xs text-muted-foreground" aria-live="polite">
              {t('settings.autosave', 'Changes are saved automatically.')}
            </motion.p>
          </motion.div>
        )}
      </div>
    </div>
  );
}
