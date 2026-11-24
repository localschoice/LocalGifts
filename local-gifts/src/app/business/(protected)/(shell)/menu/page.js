'use client';

/**
 * business.menu — the 5th bottom-nav tab, now the Menu & Prices hub (A4, screen 25). Two independent formats: Photo Menu (no review) and
 * Structured Menu (Admin-reviewed revisions). Replaces the old direct lg_menu_items list, which went public the moment it was saved; those
 * menus were carried over by migration 203.
 */
import Link from 'next/link';
import { ChevronRight, ImageIcon, ListChecks, Plus, Loader2 } from 'lucide-react';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useStructuredMenu } from '@/hooks/useStoreContent';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { PageHeader } from '@/components/shared/PageHeader';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, Crumb, FormError, StatusPill } from '@/components/business/store/StoreChrome';
import { fill } from '@/lib/i18n/a4';

function structuredStatus(state, t) {
  if (state.in_review) return { tone: 'warning', label: t('A4.menu.review', 'In Review') };
  if (state.changes_required) return { tone: 'warning', label: t('A4.menu.changes', 'Changes Required') };
  if (state.approved_waiting) return { tone: 'info', label: t('A4.menu.approved', 'Approved') };
  if (state.draft) return { tone: 'neutral', label: t('A4.menu.draft', 'Draft') };
  if (state.published) return { tone: 'success', label: t('A4.menu.published', 'Published') };
  return null;
}

export default function BusinessMenuPage() {
  const { t } = useBusinessLocalization();
  const { locationId } = useCurrentLocation();
  const { query, setVisibility } = useStructuredMenu(locationId);
  const state = query.data;
  const status = state ? structuredStatus(state, t) : null;

  return (
    <div className="flex min-h-full flex-col bg-background">
      <PageHeader title={t('A4.menu.title', 'Menu & Prices')} backHref="/business/more" />
      <div className="space-y-4 p-4">
        <p className="text-sm text-muted-foreground">{t('A4.menu.subtitle', 'Offer your menu as photos, as a typed list, or both.')}</p>
        {query.isError && <FormError>{t('A4.common.error', 'Something went wrong. Please try again.')}</FormError>}
        {query.isLoading && [1, 2].map((i) => <Skeleton key={i} className="h-36 w-full rounded-2xl" />)}

        {state && (
          <>
            {state.photo_count > 0 ? (
              <Link href="/business/menu/photos" className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm" data-testid="hub-photos">
                <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><ImageIcon className="size-5" aria-hidden="true" /></span>
                <span className="flex-1">
                  <span className="block text-sm font-bold text-navy">{t('A4.menu.photos.manage', 'Manage menu photos')}</span>
                  <span className="block text-xs text-muted-foreground">{fill(t('A4.menu.photos.count', 'Menu photos · {count}'), { count: state.photo_count })}</span>
                </span>
                <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
              </Link>
            ) : (
              <Card className="flex flex-col items-center gap-2 py-6 text-center" data-testid="hub-photos-empty">
                <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><ImageIcon className="size-5" aria-hidden="true" /></span>
                <p className="text-sm font-bold text-navy">{t('A4.menu.photos.empty', 'No menu photos yet')}</p>
                <p className="text-xs text-muted-foreground">{t('A4.menu.photos.subtitle', 'Upload pictures of your current menu or price list. Group them by category.')}</p>
                <Link href="/business/menu/photos" className="mt-1 flex items-center gap-1 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white">
                  <Plus className="size-4" aria-hidden="true" /> {t('A4.menu.photos.upload', 'Add menu photo')}
                </Link>
              </Card>
            )}

            {status ? (
              <Link href="/business/menu/structured" className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm" data-testid="hub-structured">
                <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><ListChecks className="size-5" aria-hidden="true" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-navy">{t('A4.menu.structured', 'Structured menu')}</span>
                  {state.published && <span className="block truncate text-xs text-muted-foreground">{t('A4.menu.structured.public_version', 'Public version')}: {fill(t('A4.menu.structured.version', 'Version {number}'), { number: state.published.revision_number })}</span>}
                </span>
                <StatusPill tone={status.tone}>{status.label}</StatusPill>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            ) : (
              <Card className="flex flex-col items-center gap-2 py-6 text-center" data-testid="hub-structured-empty">
                <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><ListChecks className="size-5" aria-hidden="true" /></span>
                <p className="text-sm font-bold text-navy">{t('A4.menu.list.empty', 'The menu list is not available yet')}</p>
                <p className="text-xs text-muted-foreground">{t('A4.menu.list.empty_help', 'Create a menu list and request Admin review.')}</p>
                <Link href="/business/menu/structured" className="mt-1 rounded-xl border border-border px-4 py-2.5 text-sm font-bold text-navy">{t('A4.menu.list.create', 'Create menu list')}</Link>
              </Card>
            )}

            {/* Developer Addendum 16 Nov (point 2): once LIVE with an approved Structured Menu, choose what the public page shows.
                Visibility only: nothing is deleted and no new review is needed. */}
            {state.can_choose_visibility && (
              <Card className="space-y-2.5" data-testid="hub-visibility">
                <div>
                  <p className="text-sm font-bold text-navy">{t('A4.menu.visibility.title', 'Shown on your page')}</p>
                  <p className="text-xs text-muted-foreground">{t('A4.menu.visibility.help', 'Hiding a format never deletes it. You can switch back at any time.')}</p>
                </div>
                <div role="radiogroup" aria-label={t('A4.menu.visibility.title', 'Shown on your page')} className="grid grid-cols-3 gap-2">
                  {[
                    ['both', t('A4.menu.visibility.both', 'Both')],
                    ['photos', t('A4.menu.visibility.photos', 'Photos only')],
                    ['list', t('A4.menu.visibility.list', 'Menu list only')],
                  ].map(([value, label]) => {
                    const on = (state.menu_visibility ?? 'both') === value;
                    const pending = setVisibility.isPending && setVisibility.variables === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        disabled={setVisibility.isPending}
                        onClick={() => { if (!on) setVisibility.mutate(value); }}
                        className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl border px-2 text-center text-xs font-bold transition-colors duration-200 disabled:cursor-wait ${on ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-background text-navy hover:bg-muted/50'}`}
                        data-testid={`hub-visibility-${value}`}
                      >
                        {pending && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
                        {label}
                      </button>
                    );
                  })}
                </div>
                {setVisibility.isError && <FormError>{t('A4.common.error', 'Something went wrong. Please try again.')}</FormError>}
                {state.menu_visibility === 'photos' && state.photo_count === 0 && <p className="text-xs text-warning">{t('A4.menu.visibility.photos_empty', 'You have no menu photos yet, so nothing is shown.')}</p>}
              </Card>
            )}

            <div>
              <Crumb>{t('A4.menu.live_only', 'Visible only while the business is LIVE')}</Crumb>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
