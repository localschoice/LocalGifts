'use client';

/**
 * Kids phase 2, P16 My family (adult, regular red design): every child with avatar, nickname, age band and the counts the server
 * computes from authorised data. Add opens the compact form; saving opens the new child's detail.
 */
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronRight, Plus, Users } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { ListRowsSkeleton } from '@/components/shared/Skeletons';
import { ErrorState } from '@/components/shared/ErrorState';
import { ChildAvatar } from './ChildAvatar';
import { ChildFormSheet } from './ChildFormSheet';
import { FamilyHeader, CARD, PRIMARY_BTN } from './FamilyShared';
import { AGE_FALLBACK, ageKey, familyErrorMessage, fill, useChildProfilesEnabled, useCreateChild, useFamilyChildren } from './useFamily';

const MAX_CHILDREN = 8;

export function FamilyOverview() {
  const { t } = useLocalization();
  const router = useRouter();
  const flag = useChildProfilesEnabled();
  const list = useFamilyChildren({ enabled: flag.enabled });
  const create = useCreateChild();
  const [formKey, setFormKey] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const children = list.data?.children ?? [];
  const full = children.length >= MAX_CHILDREN;

  const openForm = () => { create.reset(); setFormKey((k) => k + 1); setFormOpen(true); };
  const save = (body) => create.mutate(body, {
    onSuccess: (data) => {
      setFormOpen(false);
      if (data?.child?.id) router.push(`/profile/family/${data.child.id}`);
    },
  });

  const off = !flag.loading && !flag.enabled;
  return (
    <div className="mx-auto w-full max-w-lg p-4 pb-24 lg:max-w-3xl lg:p-8" data-testid="family-overview">
      <FamilyHeader backHref="/profile" title={t('kids.family.title', 'My family')} subtitle={t('kids.family.subtitle', 'Their own world, managed by you.')} />
      {off ? (
        <p className={`${CARD} p-5 text-sm text-muted-foreground`} data-testid="family-off">{t('kf.off', 'Child profiles are not available yet.')}</p>
      ) : flag.loading || list.isLoading ? (
        <ListRowsSkeleton rows={3} />
      ) : list.isError ? (
        <ErrorState title={familyErrorMessage(list.error, t)} message="" />
      ) : (
        <>
          {children.length === 0 ? (
            <div className={`${CARD} flex flex-col items-center gap-3 p-6 text-center`} data-testid="family-empty">
              <span className="flex size-14 items-center justify-center rounded-full bg-accent text-primary"><Users className="size-7" aria-hidden="true" /></span>
              <p className="text-[15px] text-foreground">{t('kids.family.empty', 'Add a child profile to save their wishes and creations.')}</p>
            </div>
          ) : (
            <ul className={`${CARD} divide-y divide-border/70 overflow-hidden`} data-testid="family-list">
              {children.map((c) => (
                <li key={c.id}>
                  <Link href={`/profile/family/${c.id}`} className="group flex items-center gap-3.5 p-4 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary" data-testid={`family-child-${c.id}`}>
                    <ChildAvatar avatarKey={c.avatar_key} nickname={c.nickname} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[16px] font-bold text-navy">{c.nickname}</span>
                      <span className="block text-xs text-muted-foreground">{t(ageKey(c.age_band), AGE_FALLBACK[c.age_band] ?? c.age_band)}</span>
                      <span className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground" data-testid="family-child-counts">
                        <span>{fill(t('kf.count.wishes', '{n} wishes'), { n: c.counts?.wishes ?? 0 })}</span>
                        <span>{fill(t('kf.count.gifts', '{n} gifts'), { n: c.counts?.gifts ?? 0 })}</span>
                        <span>{fill(t('kf.count.drafts', '{n} creations'), { n: c.counts?.drafts ?? 0 })}</span>
                        <span>{fill(t('kf.count.places', '{n} places'), { n: c.counts?.places ?? 0 })}</span>
                      </span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-5 flex flex-col items-center gap-2">
            <button type="button" onClick={openForm} disabled={full} className={`${PRIMARY_BTN} w-full sm:w-auto`} data-testid="family-add">
              <Plus className="size-4" aria-hidden="true" /> {t('kids.profile.add', 'Add child profile')}
            </button>
            {full && <p className="text-xs text-muted-foreground">{t('kf.limit', 'You can add up to 8 child profiles.')}</p>}
          </div>
        </>
      )}
      <ChildFormSheet
        key={formKey}
        open={formOpen}
        onOpenChange={setFormOpen}
        onSave={save}
        saving={create.isPending}
        serverError={create.isError ? familyErrorMessage(create.error, t) : null}
      />
    </div>
  );
}
