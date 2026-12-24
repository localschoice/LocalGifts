'use client';

/**
 * Kids phase 2, P16 child detail (adult, regular red design): wishes, favourite places, creations (drafts) and linked Gifts of one child,
 * edit, delete (clear confirmation), "Open kids-wereld als {nickname}" (child mode), link / unlink a Gift from the adult's own My Gifts,
 * remove a wish or a creation. A creation opens the regular Gift page, where the adult reviews and buys it as usual (client decision 6).
 */
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Gift, Heart, Loader2, MapPin, Pencil, Plus, Sparkles, Trash2, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { useLocalization } from '@/providers/LocalizationProvider';
import { ListRowsSkeleton } from '@/components/shared/Skeletons';
import { ErrorState } from '@/components/shared/ErrorState';
import { formatEuro } from '@/lib/formatCustomer';
import { ChildAvatar } from './ChildAvatar';
import { ChildFormSheet } from './ChildFormSheet';
import { AssignGiftSheet } from './AssignGiftSheet';
import { DeleteChildSheet } from './DeleteChildSheet';
import { EnterChildModeSheet } from './EnterChildModeSheet';
import { FamilyHeader, CARD, PRIMARY_BTN, GHOST_BTN } from './FamilyShared';
import {
  AGE_FALLBACK, ageKey, familyErrorMessage, fill, useAssignGift, useChildProfilesEnabled, useDeleteChild, useFamilyChild,
  useRemoveChildDraft, useRemoveChildWish, useUnassignGift, useUpdateChild,
} from './useFamily';

const giftTitle = (g, locale) => (g ? (locale === 'nl' ? g.title_nl || g.title_en : g.title_en || g.title_nl) : null);

function Section({ icon: Icon, title, count, children, action = null, testId }) {
  return (
    <section className={`${CARD} p-4`} data-testid={testId}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-[15px] font-bold text-navy">
          <Icon className="size-4 text-primary" aria-hidden="true" /> {title}
          <span className="text-xs font-semibold text-muted-foreground">({count})</span>
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Empty({ children }) {
  return <p className="py-1 text-sm text-muted-foreground">{children}</p>;
}

function RemoveButton({ label, onClick, pending, testId }) {
  return (
    <button type="button" onClick={onClick} disabled={pending} aria-label={label} title={label} data-testid={testId} className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-destructive disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
      {pending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Trash2 className="size-4" aria-hidden="true" />}
    </button>
  );
}

const ROW = 'flex items-center gap-2 py-1.5';
const ROW_LINK = 'min-w-0 flex-1 rounded-lg py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

export function ChildDetail({ childId }) {
  const { t, locale } = useLocalization();
  const router = useRouter();
  const flag = useChildProfilesEnabled();
  const q = useFamilyChild(childId, { enabled: flag.enabled, lang: locale });
  const update = useUpdateChild(childId);
  const remove = useDeleteChild(childId);
  const assign = useAssignGift(childId);
  const unassign = useUnassignGift(childId);
  const removeWish = useRemoveChildWish(childId);
  const removeDraft = useRemoveChildDraft(childId);
  const [sheet, setSheet] = useState(null); // 'edit' | 'delete' | 'assign' | 'enter'
  const [formKey, setFormKey] = useState(0);
  const failed = (err) => toast.error(familyErrorMessage(err, t));

  const off = !flag.loading && !flag.enabled;
  if (off) {
    return (
      <div className="mx-auto w-full max-w-lg p-4 pb-24 lg:max-w-3xl lg:p-8">
        <FamilyHeader backHref="/profile" title={t('kids.family.title', 'My family')} />
        <p className={`${CARD} p-5 text-sm text-muted-foreground`} data-testid="family-off">{t('kf.off', 'Child profiles are not available yet.')}</p>
      </div>
    );
  }
  if (flag.loading || q.isLoading) {
    return <div className="mx-auto w-full max-w-lg p-4 lg:max-w-3xl lg:p-8"><ListRowsSkeleton rows={4} /></div>;
  }
  if (q.isError || !q.data?.child) {
    const status = q.error?.response?.status;
    return (
      <div className="mx-auto w-full max-w-lg p-4 pb-24 lg:max-w-3xl lg:p-8">
        <FamilyHeader backHref="/profile/family" title={t('kids.family.title', 'My family')} />
        <ErrorState title={status === 404 || status === 403 ? t('kf.not_found', 'This child profile no longer exists.') : familyErrorMessage(q.error, t)} message="" />
      </div>
    );
  }

  const { child, wishes = [], places = [], drafts = [], gifts = [] } = q.data;
  const nickname = child.nickname;
  const birthday = child.birthday_day && child.birthday_month ? `${child.birthday_day} ${t(`kf.month.${child.birthday_month}`, String(child.birthday_month))}` : null;
  const assignedIds = new Set(gifts.map((g) => g.instance_id));
  const open = (name) => { if (name === 'edit') { update.reset(); setFormKey((k) => k + 1); } setSheet(name); };
  const close = (o) => { if (!o) setSheet(null); };

  return (
    <div className="mx-auto w-full max-w-lg p-4 pb-24 lg:max-w-3xl lg:p-8" data-testid="family-child-detail">
      <FamilyHeader
        backHref="/profile/family"
        title={nickname}
        subtitle={[t(ageKey(child.age_band), AGE_FALLBACK[child.age_band] ?? child.age_band), birthday && fill(t('kf.detail.birthday', 'Birthday {date}'), { date: birthday })].filter(Boolean).join(' · ')}
        actions={<ChildAvatar avatarKey={child.avatar_key} nickname={nickname} size="lg" />}
      />

      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <button type="button" onClick={() => open('enter')} className={`${PRIMARY_BTN} sm:flex-1`} data-testid="family-open-kids">
          <Sparkles className="size-4" aria-hidden="true" /> {fill(t('kf.detail.open', 'Open kids world as {nickname}'), { nickname })}
        </button>
        <button type="button" onClick={() => open('edit')} className={GHOST_BTN} data-testid="family-edit">
          <Pencil className="size-4" aria-hidden="true" /> {t('kf.detail.edit', 'Edit')}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Section icon={Heart} title={t('kids.family.wishes', 'Wishes')} count={wishes.length} testId="family-wishes">
          {wishes.length === 0 ? <Empty>{fill(t('kf.detail.wishes_empty', 'No wishes yet. {nickname} can add them in the kids world.'), { nickname })}</Empty> : (
            <ul className="divide-y divide-border/60">
              {wishes.map((w) => (
                <li key={w.id} className={ROW} data-testid={`family-wish-${w.id}`}>
                  {w.available === false ? (
                    <span className="min-w-0 flex-1 text-sm italic text-muted-foreground">{t('kf.detail.unavailable', 'No longer available')}</span>
                  ) : (
                    <Link href={`/gift/${w.id}`} className={ROW_LINK}>
                      <span className="block truncate text-sm font-semibold text-navy">{giftTitle(w, locale)}</span>
                      {w.location?.name && <span className="block truncate text-xs text-muted-foreground">{w.location.name}</span>}
                    </Link>
                  )}
                  <RemoveButton label={t('kf.detail.remove_wish', 'Remove wish')} pending={removeWish.isPending && removeWish.variables === w.id} onClick={() => removeWish.mutate(w.id, { onError: failed })} testId={`family-wish-remove-${w.id}`} />
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section icon={Wallet} title={t('kids.family.gifts', 'Received gifts')} count={gifts.length} testId="family-gifts"
          action={<button type="button" onClick={() => open('assign')} className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-sm font-semibold text-primary hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="family-assign"><Plus className="size-4" aria-hidden="true" />{t('kf.detail.assign', 'Link a Gift')}</button>}
        >
          {gifts.length === 0 ? <Empty>{t('kf.detail.gifts_empty', 'No gifts linked yet. Link a Gift from your own My Gifts.')}</Empty> : (
            <ul className="divide-y divide-border/60">
              {gifts.map((g) => (
                <li key={g.instance_id} className={ROW} data-testid={`family-gift-${g.instance_id}`}>
                  <Link href={`/my-gifts/${g.instance_id}`} className={ROW_LINK}>
                    <span className="block truncate text-sm font-semibold text-navy">{g.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">{[g.business_name, t(`kf.status.${g.status}`, g.status)].filter(Boolean).join(' · ')}</span>
                  </Link>
                  <button type="button" onClick={() => unassign.mutate(g.instance_id, { onError: failed })} disabled={unassign.isPending} className="min-h-11 shrink-0 rounded-full px-3 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid={`family-gift-unassign-${g.instance_id}`}>
                    {t('kf.detail.unassign', 'Unlink')}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section icon={Gift} title={t('kids.family.creations', 'Creations')} count={drafts.length} testId="family-drafts">
          {drafts.length === 0 ? <Empty>{t('kf.detail.drafts_empty', 'No creations yet.')}</Empty> : (
            <ul className="divide-y divide-border/60">
              {drafts.map((d) => {
                const title = giftTitle(d.gift, locale);
                const usable = d.gift && d.gift.available !== false && d.gift_id;
                return (
                  <li key={d.id} className={ROW} data-testid={`family-draft-${d.id}`}>
                    <span className="min-w-0 flex-1 py-1">
                      <span className="block truncate text-sm font-semibold text-navy">{title || t('kf.detail.unavailable', 'No longer available')}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {[t('kf.detail.draft_surprise', 'Surprise'), d.amount_cents ? formatEuro(d.amount_cents) : null, d.status === 'handed_to_adult' ? t('kf.detail.handed', 'Ready for you') : null].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    {usable && (
                      <button type="button" onClick={() => router.push(`/gift/${d.gift_id}`)} className="min-h-11 shrink-0 rounded-full px-3 text-xs font-semibold text-primary hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid={`family-draft-review-${d.id}`}>
                        {t('kf.detail.review', 'Review and buy')}
                      </button>
                    )}
                    <RemoveButton label={t('kf.detail.remove_draft', 'Remove creation')} pending={removeDraft.isPending && removeDraft.variables === d.id} onClick={() => removeDraft.mutate(d.id, { onError: failed })} testId={`family-draft-remove-${d.id}`} />
                  </li>
                );
              })}
            </ul>
          )}
        </Section>

        <Section icon={MapPin} title={t('kids.family.places', 'Favourite places')} count={places.length} testId="family-places">
          {places.length === 0 ? <Empty>{t('kf.detail.places_empty', 'No favourite places yet.')}</Empty> : (
            <ul className="divide-y divide-border/60">
              {places.map((p) => (
                <li key={p.id} className={ROW}>
                  {p.available === false ? (
                    <span className="min-w-0 flex-1 text-sm italic text-muted-foreground">{t('kf.detail.unavailable', 'No longer available')}</span>
                  ) : (
                    <Link href={`/place/${p.id}`} className={ROW_LINK}>
                      <span className="block truncate text-sm font-semibold text-navy">{p.name}</span>
                      {p.city?.name && <span className="block truncate text-xs text-muted-foreground">{p.city.name}</span>}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <div className="mt-6 flex justify-center">
        <button type="button" onClick={() => open('delete')} className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold text-destructive hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive" data-testid="family-delete">
          <Trash2 className="size-4" aria-hidden="true" /> {t('kids.family.delete', 'Remove child profile')}
        </button>
      </div>

      <ChildFormSheet
        key={formKey}
        open={sheet === 'edit'}
        onOpenChange={close}
        child={child}
        saving={update.isPending}
        serverError={update.isError ? familyErrorMessage(update.error, t) : null}
        onSave={(body) => update.mutate(body, { onSuccess: () => setSheet(null) })}
      />
      <DeleteChildSheet
        open={sheet === 'delete'}
        onOpenChange={close}
        child={child}
        remove={remove}
        onDeleted={() => { toast.success(t('kf.delete.done', 'Profile removed.')); router.replace('/profile/family'); }}
      />
      {sheet === 'assign' && (
        <AssignGiftSheet open onOpenChange={close} child={child} assignedIds={assignedIds} assign={assign} />
      )}
      <EnterChildModeSheet open={sheet === 'enter'} onOpenChange={close} child={child} />
    </div>
  );
}
