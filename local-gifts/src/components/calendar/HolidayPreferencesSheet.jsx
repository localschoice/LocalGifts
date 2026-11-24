'use client';

/**
 * Review-doc item 7 ("Gift Calendar") — brief §3: "User can enable/disable
 * holidays in Settings." Lives as a sheet off the Calendar page itself
 * (SettingsScreen.jsx's own "Manage holidays" row deep-links here) — closer
 * to the content it controls than a second copy of this list inside the
 * main Settings screen.
 */
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetTitle } from '@/components/ui/sheet';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useHolidayPreferencesQuery, useSetHolidayPreference } from '@/hooks/useGiftCalendar';
import { ToggleRow } from '@/components/profile/SettingsScreen';

export function HolidayPreferencesSheet({ open, onOpenChange }) {
  const { t, locale } = useLocalization();
  const { data: holidays, isLoading } = useHolidayPreferencesQuery();
  const setPreference = useSetHolidayPreference();

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent aria-describedby={undefined}>
        <SheetHeader>
          <SheetTitle className="text-lg font-bold">{t('calendar.holidays.title', 'Holidays')}</SheetTitle>
        </SheetHeader>
        <SheetBody className="space-y-2.5 p-5">
          {isLoading ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{t('calendar.loading', 'Loading…')}</p>
          ) : (holidays ?? []).length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{t('calendar.holidays.empty', 'No holidays available yet.')}</p>
          ) : (
            (holidays ?? []).map((holiday) => (
              <div key={holiday.id} className="rounded-2xl bg-muted/20 p-3.5">
                <ToggleRow
                  label={locale === 'nl' ? holiday.name_nl : holiday.name_en}
                  sub={holiday.country_code === 'NL' ? t('calendar.holidays.nl', 'Netherlands') : holiday.country_code === 'GLOBAL' ? t('calendar.holidays.global', 'Worldwide') : holiday.country_code}
                  checked={holiday.enabled}
                  onChange={(checked) => setPreference.mutate({ holidayId: holiday.id, enabled: checked })}
                />
              </div>
            ))
          )}
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}
