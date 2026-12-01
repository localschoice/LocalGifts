'use client';

/**
 * Review #10 - the sheet a Gift heart opens, following the supplied Route A / Route B mock:
 *   1. "Where do you want to keep this gift?"  For someone / For an occasion / Just save
 *   2. Route A: pick a person -> optionally an occasion ("Not now")
 *      Route B: pick an occasion -> optionally a person ("Not now")
 *   3. "Saved!" confirmation with Keep browsing / Go to favorites
 * Mounted once in the customer layout and driven by favoriteSheetStore.
 * `mode: 'edit'` reopens it on a single form to change the link of a saved favorite.
 *
 * #8 (client brief 1 Dec 2026, "Save Gift: Occasion Selection"): the occasion step is two compact screens. Screen 1 = the nine most
 * common occasions in a 3x3 grid (TOP_OCCASIONS, mapped to existing Give occasion records) + "Bekijk alle gelegenheden"; screen 2 = the
 * full occasion library alphabetically, grouped by initial letter. One selection, kept across both screens; selected = light-red fill,
 * red border and check; no icons. "For an occasion" now saves straight from it with a fixed red "Opslaan" (no "Volgende" / person step).
 */
import { useState } from 'react';
import Link from 'next/link';
import { Check, ChevronRight, Gift, Heart, Plus, User, CalendarHeart, Bookmark, X } from 'lucide-react';
import { motion } from 'motion/react';
import { Sheet, SheetContent, SheetBody, SheetFooter, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useGiveTaxonomy } from '@/hooks/useGive';
import { useSaveFavorite, useFavoritesQuery } from '@/hooks/useFavorites';
import { useFavoriteSheetStore } from '@/stores/favoriteSheetStore';
import { getRecentGiveRecipients } from '@/lib/recentGiveRecipients';

const AVATAR_TONES = ['bg-rose-100 text-rose-700', 'bg-sky-100 text-sky-700', 'bg-amber-100 text-amber-700', 'bg-emerald-100 text-emerald-700', 'bg-violet-100 text-violet-700'];
const toneFor = (name) => AVATAR_TONES[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % AVATAR_TONES.length];

// #8: the nine grid occasions in the client's order, each mapped to an existing Give occasion record (give_taxonomy_items, group
// occasion). Labels are the client's copy (favorites.sheet.top.*); a key the live library does not offer is left out of the grid.
// Jubileum: the generic 'anniversary' record is switched off (migration 219), so it maps to the active Relatiejubileum; Huwelijk = Bruiloft;
// Geslaagd / Graduation = Geslaagd.
export const TOP_OCCASIONS = [
  { key: 'birthday', id: 'birthday', nl: 'Verjaardag', en: 'Birthday' },
  { key: 'thank_you', id: 'thank_you', nl: 'Bedankt', en: 'Thank you' },
  { key: 'just_because', id: 'just_because', nl: 'Zomaar', en: 'Just because' },
  { key: 'occasion.geboorte', id: 'new_baby', nl: 'Geboorte', en: 'New baby' },
  { key: 'occasion.bruiloft', id: 'wedding', nl: 'Huwelijk', en: 'Wedding' },
  { key: 'occasion.relatiejubileum', id: 'anniversary', nl: 'Jubileum', en: 'Anniversary' },
  { key: 'get_well', id: 'get_well', nl: 'Beterschap', en: 'Get well soon' },
  { key: 'occasion.nieuwe_woning', id: 'new_home', nl: 'Nieuwe woning', en: 'New home' },
  { key: 'occasion.geslaagd', id: 'graduation', nl: 'Geslaagd', en: 'Graduation' },
];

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
  const [showAll, setShowAll] = useState(false); // #8: screen 2 (all occasions) of the occasion step
  const [recent] = useState(() => getRecentGiveRecipients());

  const occasions = taxonomy?.occasions ?? [];
  const occasionLabel = (key) => {
    const o = occasions.find((x) => x.system_key === key);
    return t(`give.taxonomy.occasion.${key}`, o ? (locale === 'nl' ? o.label_nl || o.label_en : o.label_en) : key);
  };

  // #8: screen 2 = every library occasion, alphabetical in the shown language, grouped by initial letter.
  const collator = new Intl.Collator(locale === 'nl' ? 'nl' : 'en', { sensitivity: 'base' });
  const allSorted = occasions.map((o) => ({ key: o.system_key, label: occasionLabel(o.system_key) })).sort((a, b) => collator.compare(a.label, b.label));
  const letterGroups = [];
  for (const o of allSorted) {
    const letter = (o.label.normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '').charAt(0) || '#').toUpperCase();
    const last = letterGroups[letterGroups.length - 1];
    if (last && last.letter === letter) last.items.push(o); else letterGroups.push({ letter, items: [o] });
  }
  const available = new Set(occasions.map((o) => o.system_key));
  const topOccasions = TOP_OCCASIONS.filter((o) => available.has(o.key));
  const selectedOutsideGrid = occasion && !topOccasions.some((o) => o.key === occasion) ? occasionLabel(occasion) : null;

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

  // #8 screen 1: compact 3x3 grid of the nine common occasions + "Bekijk alle gelegenheden". Tapping the selected tile again clears it.
  const pick = (key) => setOccasion(occasion === key ? '' : key);
  const occasionGrid = (
    <div className="space-y-2" data-testid="fav-occasion-grid">
      <div className="grid grid-cols-3 gap-2">
        {topOccasions.map((o) => {
          const selected = occasion === o.key;
          return (
            <button key={o.key} type="button" onClick={() => pick(o.key)} aria-pressed={selected} data-testid="fav-occasion" data-occasion={o.key}
              className={`relative flex min-h-11 items-center justify-center rounded-xl border px-1.5 py-2.5 text-center text-[13px] font-semibold leading-tight transition-colors ${selected ? 'border-primary bg-accent text-primary' : 'border-transparent bg-muted/70 text-navy hover:border-primary/30'}`}>
              <span className="min-w-0 break-words">{t(`favorites.sheet.top.${o.id}`, locale === 'nl' ? o.nl : o.en)}</span>
              {selected && <Check className="absolute right-1 top-1 size-3.5 stroke-[3]" aria-hidden="true" data-testid="fav-occasion-check" />}
            </button>
          );
        })}
      </div>
      <button type="button" onClick={() => setShowAll(true)} data-testid="fav-all-occasions"
        className="flex min-h-12 w-full items-center gap-2 border-b border-border/70 px-1 text-left text-sm font-semibold text-navy">
        <span className="flex-1">{t('favorites.sheet.viewAllOccasions', 'View all occasions')}</span>
        {selectedOutsideGrid && <span className="max-w-[45%] truncate text-xs font-semibold text-primary" data-testid="fav-all-selected">{selectedOutsideGrid}</span>}
        <ChevronRight className="size-5 shrink-0 text-navy" aria-hidden="true" />
      </button>
    </div>
  );

  // #8 screen 2: the occasion library, alphabetical, small letter headings, compact rows with subtle dividers.
  const occasionAll = (
    <div data-testid="fav-occasion-all">
      {letterGroups.map((g) => (
        <section key={g.letter} aria-label={g.letter}>
          <h3 className="bg-muted/60 px-2 py-0.5 text-[11px] font-semibold text-muted-foreground" data-testid="fav-occasion-letter">{g.letter}</h3>
          <ul className="divide-y divide-border/60">
            {g.items.map((o) => {
              const selected = occasion === o.key;
              return (
                <li key={o.key}>
                  <button type="button" onClick={() => pick(o.key)} aria-pressed={selected} data-testid="fav-occasion-row" data-occasion={o.key}
                    className={`flex min-h-11 w-full items-center gap-2 border px-2 py-2 text-left text-sm transition-colors ${selected ? 'rounded-lg border-primary bg-accent font-semibold text-primary' : 'border-transparent text-navy hover:bg-muted/50'}`}>
                    <span className="flex-1">{o.label}</span>
                    {selected && <Check className="size-4 shrink-0 stroke-[3]" aria-hidden="true" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );

  const occasionTitle = (text) => <h2 className="text-lg font-bold text-navy" data-testid="fav-occasion-title">{text}</h2>;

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
          {header(t('favorites.sheet.person', 'Who is it for?'), { back: () => setView('choose') })}
          <SheetBody className="space-y-5 px-5 pb-4">
            {heading(t('favorites.sheet.personTitle', 'Who do you want to keep this for?'))}
            {personGrid}
          </SheetBody>
          {footer(t('favorites.sheet.next', 'Next'), () => setView('occasion'), !person, 'fav-next')}
        </>
      )}

      {view === 'occasion' && (
        <>
          {header(t('favorites.sheet.occasion', 'Which occasion?'), { back: () => (showAll ? setShowAll(false) : setView(route === 'person' ? 'person' : 'choose')) })}
          <SheetBody className="space-y-3 px-5 pb-4">
            {occasionTitle(showAll
              ? t('favorites.sheet.allOccasions', 'All occasions')
              : route === 'person' ? t('favorites.sheet.alsoOccasion', 'Do you also want to link this to an occasion?') : t('favorites.sheet.linkOccasion', 'Link an occasion'))}
            {showAll ? occasionAll : occasionGrid}
          </SheetBody>
          {footer(t('favorites.sheet.save', 'Save'), () => finish({ person_name: route === 'person' ? (person || null) : null, occasion_key: occasion || null }), route !== 'person' && !occasion, 'fav-save')}
        </>
      )}

      {view === 'form' && (
        <>
          {header(t('favorites.sheet.editTitle', 'Who or what is this for?'), showAll ? { back: () => setShowAll(false) } : undefined)}
          <SheetBody className="space-y-6 px-5 pb-4">
            {showAll ? (
              <div className="space-y-3">{occasionTitle(t('favorites.sheet.allOccasions', 'All occasions'))}{occasionAll}</div>
            ) : (
              <>
                {heading(t('favorites.sheet.editTitle', 'Who or what is this for?'))}
                {personGrid}
                {occasionGrid}
              </>
            )}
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
