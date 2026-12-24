'use client';

/**
 * LocalGifts for Kids phase 2 - P10 My creations ("Helemaal zelfgemaakt.") in child mode. Three tabs over existing objects:
 *   Verrassingen  the child's surprise drafts on the server (Gift preview + recipient). Tap -> the Kids Gift page in give context with
 *                 this draft; "Samen verder" -> the parent gate (checkout_draft) -> the regular Gift page for the adult to pay; delete
 *                 asks first (a draft cannot be brought back). A draft never commits to a payment.
 *   Kaarten / Uitnodigingen  the card library and invitations for children arrive in phase 3: a clear "coming soon" state.
 * "Maak iets nieuws" opens a small choice sheet: Verrassing -> Kids Give; Kaart / Uitnodiging shown as coming soon.
 */
import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Gift as GiftIcon, Mail, PenLine, Trash2, ArrowRight, X, Sparkles, ImageOff } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useChildDrafts, useMigrateLocalDrafts, childKeys } from '@/hooks/useKidsChild';
import { useChildSessionToken } from '@/hooks/useChildMode';
import { useParentGate } from '@/components/kids/ParentGate';
import { kidsChildApi } from '@/services/kidsChildApi';
import { KIDS_RECIPIENTS } from '@/lib/kids/give';
import { giftTitle } from '@/lib/giftTitle';
import { resolveGiftImageUrl } from '@/lib/giftVoucherImages';
import { cn } from '@/lib/utils';
import { ChildPageTitle, ChildEmpty, ChildGridSkeleton, childScreen } from './ChildShared';
import { childDraftHref } from './ChildPersonalModule';

const TABS = [
  { key: 'cards', label: 'kids.creations.cards', fb: 'Cards' },
  { key: 'invites', label: 'kids.creations.invites', fb: 'Invitations' },
  { key: 'surprises', label: 'kids.creations.surprises', fb: 'Surprises' },
];

const pill = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-[14px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50';

function SurpriseCard({ draft, onDelete, onFinish }) {
  const { t, locale } = useLocalization();
  const gift = draft.gift && draft.gift.available !== false ? draft.gift : null;
  const title = gift ? giftTitle(gift, locale) : t('kids.gift.unavailable', "This gift isn't available right now.");
  const recipient = KIDS_RECIPIENTS.find((r) => r.key === draft.recipient_key);
  const status = draft.status === 'handed_to_adult' ? t('kidsc.creations.handed', 'Waiting with a grown-up') : t('kids.creations.ready_together', 'Ready to finish together');
  const preview = (
    <>
      <span className="relative block aspect-[4/3] w-full overflow-hidden bg-muted">
        {gift
          ? <Image src={resolveGiftImageUrl(gift)} alt="" fill sizes="(min-width: 1024px) 30vw, 100vw" className="object-cover" unoptimized />
          : <span className="flex h-full w-full items-center justify-center text-muted-foreground/40"><ImageOff className="size-10" aria-hidden="true" /></span>}
        <span className="absolute left-2 top-2 rounded-full bg-background/95 px-2.5 py-1 text-[11px] font-bold text-[var(--primary-text)]">{t('kidsc.creations.surprise_label', 'Surprise')}</span>
      </span>
      <span className="block space-y-0.5 px-3 pt-3">
        <span className="line-clamp-2 block text-[15px] font-bold leading-tight text-foreground">{title}</span>
        {recipient && <span className="block text-xs text-muted-foreground">{t('kidsc.creations.for', 'For {name}').replace('{name}', t(recipient.labelKey, recipient.key))}</span>}
        <span className="block text-xs font-semibold text-[var(--primary-text)]" data-testid="kids-draft-status">{status}</span>
      </span>
    </>
  );
  return (
    <li className="flex flex-col overflow-hidden rounded-2xl bg-card shadow-sm ring-1 ring-black/5" data-testid="kids-draft-card" data-draft-id={draft.id}>
      {gift
        ? <Link href={childDraftHref(draft)} className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="kids-draft-open">{preview}</Link>
        : <div className="opacity-80">{preview}</div>}
      <div className="mt-auto flex items-center gap-2 p-3">
        {gift && (
          <button type="button" onClick={() => onFinish(draft)} className={cn(pill, 'flex-1 bg-primary text-primary-foreground hover:bg-primary/90')} data-testid="kids-draft-finish">
            {t('kids.creations.finish', 'Continue together')} <ArrowRight className="size-4" aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          onClick={() => onDelete(draft)}
          aria-label={t('kidsc.creations.delete_aria', 'Remove {name}').replace('{name}', title)}
          className={cn(pill, 'size-11 shrink-0 border-2 border-border bg-background px-0 text-foreground hover:bg-muted', !gift && 'ml-auto')}
          data-testid="kids-draft-delete"
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}

function ComingSoon({ icon, text, testId }) {
  const { t } = useLocalization();
  return <ChildEmpty icon={icon} title={t('kidsc.creations.soon_title', 'Coming soon!')} body={text} testId={testId} />;
}

export function ChildCreationsScreen() {
  const { t } = useLocalization();
  const router = useRouter();
  const token = useChildSessionToken();
  const queryClient = useQueryClient();
  const gate = useParentGate();
  useMigrateLocalDrafts();
  const drafts = useChildDrafts();
  const [tab, setTab] = useState('surprises');
  const [newOpen, setNewOpen] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const surprises = (drafts.data ?? []).filter((d) => d.kind === 'surprise');

  async function doDelete() {
    if (!confirm || deleting) return;
    setDeleting(true);
    const key = childKeys.drafts(token);
    const previous = queryClient.getQueryData(key);
    queryClient.setQueryData(key, (old = []) => old.filter((d) => d.id !== confirm.id));
    try {
      await kidsChildApi.deleteDraft(confirm.id);
      toast.success(t('kidsc.creations.deleted', 'Design removed.'));
      setConfirm(null);
    } catch (err) {
      if (err?.response?.status === 404) { setConfirm(null); } else {
        queryClient.setQueryData(key, previous);
        toast.error(t('kids.common.error', 'Something went wrong. Let’s try again.'));
      }
    } finally {
      setDeleting(false);
      queryClient.invalidateQueries({ queryKey: key });
    }
  }

  return (
    <div className={childScreen} data-testid="kids-creations">
      <ChildPageTitle
        eyebrow={t('kids.creations.title', 'My creations')}
        title={t('kids.creations.hero', 'Made by me.')}
        subtitle={t('kids.creations.subtitle', 'Find all your lovely ideas here.')}
      />
      <div role="tablist" aria-label={t('kids.creations.title', 'My creations')} className="flex gap-2 overflow-x-auto" data-testid="kids-creations-tabs">
        {TABS.map((x) => (
          <button
            key={x.key}
            type="button"
            role="tab"
            id={`kids-creations-tab-${x.key}`}
            aria-selected={tab === x.key}
            aria-controls={`kids-creations-panel-${x.key}`}
            onClick={() => setTab(x.key)}
            className={cn(pill, 'shrink-0', tab === x.key ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground hover:bg-accent')}
            data-testid={`kids-creations-tab-${x.key}`}
          >
            {t(x.label, x.fb)}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`kids-creations-panel-${tab}`} aria-labelledby={`kids-creations-tab-${tab}`}>
        {tab === 'cards' && <ComingSoon icon={PenLine} text={t('kidsc.creations.cards_soon', 'Soon you can make your own cards here.')} testId="kids-creations-cards-soon" />}
        {tab === 'invites' && <ComingSoon icon={Mail} text={t('kidsc.creations.invites_soon', 'Soon you can make your own invitations here.')} testId="kids-creations-invites-soon" />}
        {tab === 'surprises' && (
          <>
            {drafts.isLoading && <ChildGridSkeleton />}
            {drafts.isError && (
              <div className="flex flex-col items-start gap-2" role="alert">
                <p className="text-sm text-muted-foreground">{t('kids.common.error', 'Something went wrong. Let’s try again.')}</p>
                <Button variant="outline" className="rounded-full" onClick={() => drafts.refetch()}>{t('kids.common.retry', 'Try again')}</Button>
              </div>
            )}
            {drafts.isSuccess && !surprises.length && (
              <ChildEmpty icon={GiftIcon} title={t('kids.creations.empty', 'What shall we make today?')} body={t('kidsc.creations.surprise_empty', 'Make a surprise for someone you love.')} ctaHref="/kids/give" ctaLabel={t('kids.creations.surprise', 'A special surprise')} testId="kids-creations-surprises-empty" />
            )}
            {surprises.length > 0 && (
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="kids-creations-surprises">
                {surprises.map((d) => (
                  <SurpriseCard key={d.id} draft={d} onDelete={setConfirm} onFinish={(draft) => gate.request({ action: 'checkout_draft', objectId: draft.id })} />
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      <button type="button" onClick={() => setNewOpen(true)} className={cn(pill, 'min-h-12 self-center bg-primary px-6 text-[15px] text-primary-foreground shadow-md hover:bg-primary/90')} data-testid="kids-creations-new">
        <Plus className="size-5" aria-hidden="true" /> {t('kids.creations.new', 'Make something new')}
      </button>

      <Sheet open={newOpen} onOpenChange={setNewOpen}>
        <SheetContent className="theme-kids" data-testid="kids-creations-new-sheet">
          <SheetHeader>
            <SheetTitle className="text-lg font-extrabold text-foreground">{t('kids.creations.choose', 'What would you like to make?')}</SheetTitle>
            <button type="button" onClick={() => setNewOpen(false)} aria-label={t('kids.common.close', 'Close')} className="flex size-11 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <X className="size-5" aria-hidden="true" />
            </button>
          </SheetHeader>
          <SheetBody className="space-y-2 px-5 pb-6">
            <button type="button" onClick={() => { setNewOpen(false); router.push('/kids/give'); }} className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-accent px-4 text-left text-[15px] font-bold text-foreground hover:bg-accent/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="kids-new-surprise">
              <GiftIcon className="size-6 text-primary" aria-hidden="true" /> <span className="flex-1">{t('kids.creations.surprise', 'A special surprise')}</span> <ArrowRight className="size-4" aria-hidden="true" />
            </button>
            {[{ key: 'card', icon: PenLine, label: t('kids.creations.card', 'A lovely card') }, { key: 'invite', icon: Sparkles, label: t('kids.creations.invite', 'An invitation') }].map(({ key, icon: Icon, label }) => (
              <button key={key} type="button" disabled aria-disabled="true" className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-muted px-4 text-left text-[15px] font-bold text-muted-foreground" data-testid={`kids-new-${key}`}>
                <Icon className="size-6" aria-hidden="true" /> <span className="flex-1">{label}</span>
                <span className="rounded-full bg-background px-2.5 py-1 text-[11px] font-bold text-[var(--primary-text)]">{t('kidsc.creations.soon_badge', 'Soon')}</span>
              </button>
            ))}
          </SheetBody>
        </SheetContent>
      </Sheet>

      <Sheet open={!!confirm} onOpenChange={(o) => { if (!o) setConfirm(null); }}>
        <SheetContent className="theme-kids" data-testid="kids-draft-delete-sheet">
          <SheetHeader>
            <SheetTitle className="text-lg font-extrabold text-foreground">{t('kids.creations.delete', 'Remove this design?')}</SheetTitle>
          </SheetHeader>
          <SheetBody className="space-y-3 px-5 pb-6">
            <p className="text-sm text-muted-foreground">{t('kidsc.creations.delete_body', "You can't get it back afterwards.")}</p>
            <button type="button" onClick={doDelete} disabled={deleting} className={cn(pill, 'min-h-12 w-full bg-primary text-primary-foreground hover:bg-primary/90')} data-testid="kids-draft-delete-confirm">
              {t('kids.common.remove', 'Remove')}
            </button>
            <button type="button" onClick={() => setConfirm(null)} className={cn(pill, 'min-h-12 w-full border-2 border-border bg-background text-foreground hover:bg-muted')} data-testid="kids-draft-delete-cancel">
              {t('kids.common.cancel', 'Cancel')}
            </button>
          </SheetBody>
        </SheetContent>
      </Sheet>
    </div>
  );
}
