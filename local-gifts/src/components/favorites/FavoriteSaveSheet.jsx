'use client';

/**
 * Review #10 - the sheet a Gift heart opens, following the supplied Route A / Route B mock:
 *   1. "Where do you want to keep this gift?"  For someone / For an occasion / Just save
 *   2. Route A: pick a person -> optionally an occasion ("Not now")
 *      Route B: pick an occasion -> optionally a person ("Not now")
 *   3. "Saved!" confirmation with Keep browsing / Go to favorites
 * Mounted once in the customer layout and driven by favoriteSheetStore.
 * `mode: 'edit'` reopens it on a single form to change the link of a saved favorite.
 */
import { useState } from 'react';
import Link from 'next/link';
import { Check, ChevronRight, Clock, Gift, Heart, Plus, User, CalendarHeart, Bookmark, X } from 'lucide-react';
import { motion } from 'motion/react';
import { Sheet, SheetContent, SheetBody, SheetFooter, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useGiveTaxonomy } from '@/hooks/useGive';
import { useSaveFavorite, useFavoritesQuery } from '@/hooks/useFavorites';
import { useFavoriteSheetStore } from '@/stores/favoriteSheetStore';
import { getRecentGiveRecipients } from '@/lib/recentGiveRecipients';
import { GiveTaxonomyIcon } from '@/lib/giveIcons';

const AVATAR_TONES = ['bg-rose-100 text-rose-700', 'bg-sky-100 text-sky-700', 'bg-amber-100 text-amber-700', 'bg-emerald-100 text-emerald-700', 'bg-violet-100 text-violet-700'];
const toneFor = (name) => AVATAR_TONES[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % AVATAR_TONES.length];

export function FavoriteSaveSheet() {
  const target = useFavoriteSheetStore((s) => s.target);
  const close = useFavoriteSheetStore((s) => s.close);
  return (
    <Sheet open={!!target} onOpenChange={(open) => { if (!open) close(); }}>
      {target && <SheetInner key={`${target.id}:${target.mode}`} target={target} close={close} />}
    </Sheet>
  );
}

function SheetInner({ target, close }) {
  const { t, locale } = useLocalization();
  const { data: taxonomy } = useGiveTaxonomy();
  const { data: favs } = useFavoritesQuery('gift');
  const { save } = useSaveFavorite();
  const [view, setView] = useState(target.mode === 'edit' ? 'form' : 'choose'); // choose | person | occasion | form | done
  const [route, setRoute] = useState(null); // 'person' (Route A) | 'occasion' (Route B)
  const [person, setPerson] = useState(target.person_name ?? '');
  const [occasion, setOccasion] = useState(target.occasion_key ?? '');
  const [newName, setNewName] = useState('');
  const [addingName, setAddingName] = useState(false);
  const [busy, setBusy] = useState(false);
  const [recent] = useState(() => getRecentGiveRecipients());

  const occasions = taxonomy?.occasions ?? [];
  const occasionLabel = (key) => {
    const o = occasions.find((x) => x.system_key === key);
    return t(`give.taxonomy.occasion.${key}`, o ? (locale === 'nl' ? o.label_nl || o.label_en : o.label_en) : key);
  };

  // People the customer already uses: earlier favorites first, then recent Give recipients.
  const people = [...new Set([...(favs?.items ?? []).map((i) => i.person_name), ...recent.map((r) => r.name)].filter(Boolean))].slice(0, 8);
  if (person && !people.includes(person)) people.unshift(person);

  async function finish(meta) {
    setBusy(true);
    try {
      await save(target.type, target.id, meta, { edit: target.mode === 'edit' });
      setPerson(meta.person_name ?? '');
      setOccasion(meta.occasion_key ?? '');
      setView('done');
    } catch {
      setBusy(false);
    }
  }

  const header = (title, { back } = {}) => (
    <div className="flex items-start justify-between gap-3 px-5 pb-1 pt-3">
      {back ? (
        <button type="button" onClick={back} className="-ml-1 rounded-full p-1 text-sm text-muted-foreground" aria-label={t('common.back', 'Back')}>←</button>
      ) : <span />}
      <button type="button" onClick={close} aria-label={t('common.close', 'Close')} className="rounded-full p-1 text-muted-foreground hover:bg-muted">
        <X className="size-5" />
      </button>
      <SheetTitle className="sr-only">{title}</SheetTitle>
    </div>
  );

  const heading = (text, hint) => (
    <div className="space-y-1 text-center">
      <h2 className="text-xl font-bold text-navy">{text}</h2>
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
    </div>
  );

  const optionRow = (Icon, title, hint, onClick, testid) => (
    <button type="button" data-testid={testid} onClick={onClick} className="flex w-full items-center gap-3 rounded-2xl bg-muted/60 p-4 text-left transition-colors hover:bg-primary/5">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-background text-primary shadow-sm"><Icon className="size-5" /></span>
      <span className="flex-1">
        <span className="block font-semibold">{title}</span>
        <span className="block text-sm text-muted-foreground">{hint}</span>
      </span>
      <ChevronRight className="size-5 text-muted-foreground" aria-hidden="true" />
    </button>
  );

  const personGrid = (
    <div>
      <div className="grid grid-cols-3 gap-3">
        {people.map((name) => {
          const selected = person === name;
          return (
            <button key={name} type="button" onClick={() => setPerson(selected ? '' : name)} className="flex flex-col items-center gap-1.5" aria-pressed={selected} data-testid="fav-person">
              <span className={`relative flex size-16 items-center justify-center rounded-full text-xl font-bold ring-2 transition ${toneFor(name)} ${selected ? 'ring-primary' : 'ring-transparent'}`}>
                {name.slice(0, 1).toUpperCase()}
                {selected && <span className="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="size-3" /></span>}
              </span>
              <span className="max-w-full truncate text-sm font-medium">{name}</span>
            </button>
          );
        })}
        <button type="button" onClick={() => setAddingName(true)} className="flex flex-col items-center gap-1.5" data-testid="fav-new-name">
          <span className="flex size-16 items-center justify-center rounded-full bg-primary/10 text-primary"><Plus className="size-6" /></span>
          <span className="text-sm font-medium">{t('favorites.sheet.newName', 'New name')}</span>
        </button>
      </div>
      {addingName && (
        <div className="mt-4 flex gap-2">
          <input
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value.slice(0, 60))}
            placeholder={t('favorites.sheet.personPlaceholder', 'Type a name')}
            aria-label={t('favorites.sheet.personPlaceholder', 'Type a name')}
            className="h-11 flex-1 rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
          />
          <Button
            type="button"
            variant="outline"
            disabled={!newName.trim()}
            onClick={() => { setPerson(newName.trim()); setNewName(''); setAddingName(false); }}
          >
            {t('favorites.sheet.add', 'Add')}
          </Button>
        </div>
      )}
    </div>
  );

  const occasionList = (withNotNow) => (
    <div className="space-y-2">
      {occasions.map((o) => {
        const selected = occasion === o.system_key;
        return (
          <button key={o.system_key} type="button" onClick={() => setOccasion(selected ? '' : o.system_key)} aria-pressed={selected} data-testid="fav-occasion"
            className={`flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm font-medium transition-colors ${selected ? 'bg-primary/10 text-primary' : 'bg-muted/60 hover:bg-primary/5'}`}>
            <GiveTaxonomyIcon iconKey={o.icon_key} className="size-5 shrink-0" />
            <span className="flex-1">{occasionLabel(o.system_key)}</span>
            {selected && <Check className="size-4" />}
          </button>
        );
      })}
      {withNotNow && (
        <button type="button" onClick={() => setOccasion('')} aria-pressed={!occasion} data-testid="fav-not-now"
          className={`flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm font-medium transition-colors ${!occasion ? 'bg-muted text-foreground' : 'bg-muted/60'}`}>
          <Clock className="size-5 shrink-0" />
          <span className="flex-1">{t('favorites.sheet.notNow', 'Not now')}</span>
          {!occasion && <Check className="size-4" />}
        </button>
      )}
    </div>
  );

  const footer = (label, onClick, disabled, testid) => (
    <SheetFooter>
      <Button className="h-12 w-full rounded-full text-base font-bold" disabled={disabled || busy} onClick={onClick} data-testid={testid}>
        {label} {testid === 'fav-next' && '→'}
      </Button>
    </SheetFooter>
  );

  return (
    <SheetContent>
      {view === 'choose' && (
        <>
          {header(t('favorites.sheet.chooseTitle', 'Where do you want to keep this gift?'))}
          <SheetBody className="space-y-5 px-5 pb-6">
            <div className="flex justify-center"><Heart className="size-9 fill-primary text-primary" aria-hidden="true" /></div>
            {heading(t('favorites.sheet.chooseTitle', 'Where do you want to keep this gift?'))}
            <div className="space-y-3">
              {optionRow(User, t('favorites.sheet.forSomeone', 'For someone'), t('favorites.sheet.forSomeoneHint', 'Link to a name'), () => { setRoute('person'); setView('person'); }, 'fav-for-someone')}
              {optionRow(CalendarHeart, t('favorites.sheet.forOccasion', 'For an occasion'), t('favorites.sheet.forOccasionHint', 'Link to a moment'), () => { setRoute('occasion'); setView('occasion'); }, 'fav-for-occasion')}
              {optionRow(Bookmark, t('favorites.sheet.justSave', 'Just save'), t('favorites.sheet.justSaveHint', 'No link'), () => finish({}), 'fav-just-save')}
            </div>
          </SheetBody>
        </>
      )}

      {view === 'person' && (
        <>
          {header(t('favorites.sheet.person', 'Who is it for?'), { back: () => setView(route === 'occasion' ? 'occasion' : 'choose') })}
          <SheetBody className="space-y-5 px-5 pb-4">
            {heading(
              route === 'occasion' ? t('favorites.sheet.alsoPerson', 'Do you also want to link this to someone?') : t('favorites.sheet.personTitle', 'Who do you want to keep this for?')
            )}
            {personGrid}
          </SheetBody>
          {route === 'occasion'
            ? footer(t('favorites.sheet.save', 'Save'), () => finish({ person_name: person || null, occasion_key: occasion || null }), false, 'fav-save')
            : footer(t('favorites.sheet.next', 'Next'), () => setView('occasion'), !person, 'fav-next')}
        </>
      )}

      {view === 'occasion' && (
        <>
          {header(t('favorites.sheet.occasion', 'Which occasion?'), { back: () => setView(route === 'person' ? 'person' : 'choose') })}
          <SheetBody className="space-y-5 px-5 pb-4">
            {heading(
              route === 'person' ? t('favorites.sheet.alsoOccasion', 'Do you also want to link this to an occasion?') : t('favorites.sheet.occasionTitle', 'Which occasion do you want to link?')
            )}
            {occasionList(route === 'person')}
          </SheetBody>
          {route === 'person'
            ? footer(t('favorites.sheet.save', 'Save'), () => finish({ person_name: person || null, occasion_key: occasion || null }), false, 'fav-save')
            : footer(t('favorites.sheet.next', 'Next'), () => setView('person'), !occasion, 'fav-next')}
        </>
      )}

      {view === 'form' && (
        <>
          {header(t('favorites.sheet.editTitle', 'Who or what is this for?'))}
          <SheetBody className="space-y-6 px-5 pb-4">
            {heading(t('favorites.sheet.editTitle', 'Who or what is this for?'))}
            {personGrid}
            {occasionList(true)}
          </SheetBody>
          {footer(t('favorites.sheet.update', 'Update'), () => finish({ person_name: person || null, occasion_key: occasion || null }), false, 'fav-save')}
        </>
      )}

      {view === 'done' && (
        <>
          {header(t('favorites.sheet.doneTitle', 'Saved!'))}
          <SheetBody className="px-5 pb-6">
            <motion.div initial={{ scale: 0.85, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 18 }} className="flex flex-col items-center gap-3 py-2 text-center" data-testid="fav-done">
              <span className="relative flex size-20 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Gift className="size-9" aria-hidden="true" />
                <span className="absolute -bottom-1 -right-1 flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="size-4" /></span>
              </span>
              <h2 className="text-xl font-bold text-navy">{t('favorites.sheet.doneTitle', 'Saved!')}</h2>
              <p className="text-sm text-muted-foreground">
                {person || occasion
                  ? t('favorites.sheet.doneFor', 'This gift is saved for {what}.').replace('{what}', [person, occasion ? occasionLabel(occasion) : null].filter(Boolean).join(' · '))
                  : t('favorites.sheet.doneGeneric', 'This gift is saved to your favorites.')}
              </p>
            </motion.div>
            <div className="mt-4 space-y-2">
              <Button className="h-12 w-full rounded-full font-bold" onClick={close} data-testid="fav-keep-browsing">{t('favorites.sheet.keepBrowsing', 'Keep browsing')}</Button>
              <Button variant="outline" className="h-12 w-full rounded-full font-bold" render={<Link href="/favorites" onClick={close} />} nativeButton={false}>
                {t('favorites.sheet.toFavorites', 'Go to favorites')}
              </Button>
            </div>
          </SheetBody>
        </>
      )}
    </SheetContent>
  );
}
