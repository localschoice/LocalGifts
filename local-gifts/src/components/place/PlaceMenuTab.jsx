'use client';

/**
 * Place Detail — Menu & Prices tab (client review 2023-10-26, "Store Pages
 * — 4 tabs"). The old `/place/[id]/menu` route redirects here (?tab=menu).
 * A4: two formats, Photo Menu and the published Structured Menu; see
 * PlaceMenuTab below for how they are offered.
 */
import { useState } from 'react';
import Image from 'next/image';
import { useQuery } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'motion/react';
import {
  ChevronLeft, ChevronRight, Utensils, Tag,
  Activity, Hammer, Compass, Mountain, Palette, PartyPopper,
  ShoppingBasket, Flower2, Sandwich, Shirt, Home, BookOpen, Gem, Gift,
  Scissors, Sparkles, Stethoscope, Dumbbell, Hand, PawPrint, Briefcase,
  UtensilsCrossed, Coffee, CupSoda, Croissant, ShoppingBag, Beer,
} from 'lucide-react';
import { lgCustomerApi } from '@/services/customerApi';
import { useLocalization } from '@/providers/LocalizationProvider';
import { Skeleton } from '@/components/ui/skeleton';
import { formatMenuPrice } from '@/lib/menuPrice';
import { fill } from '@/lib/i18n/a4';

// The 28 real subcategories from the admin taxonomy (localhost:3002/admin/
// categories), grouped here by their main category for readability. Any
// category value not in this map (including the legacy lowercase set
// above, and anything a business admin adds later) falls back to the
// generic Tag icon — see GENERIC_ICON below.
const CATEGORY_ICONS = {
  // Experiences
  'Activities': Activity,
  'Workshops': Hammer,
  'Days Out': Compass,
  'Sports & Adventure': Mountain,
  'Culture': Palette,
  'Entertainment': PartyPopper,
  // Shops
  'Groceries': ShoppingBasket,
  'Flowers & Plants': Flower2,
  'Delicatessen': Sandwich,
  'Fashion': Shirt,
  'Home': Home,
  'Books & Hobby': BookOpen,
  'Jewelry': Gem,
  'Gift & Specialty Stores': Gift,
  // Services & Care
  'Hair & Beauty': Scissors,
  'Wellness & Spa': Sparkles,
  'Health & Medical': Stethoscope,
  'Fitness & Personal Training': Dumbbell,
  'Massage': Hand,
  'Barbershop': Scissors,
  'Pet Care': PawPrint,
  'Professional Services': Briefcase,
  // Eat & Drink
  'Restaurants': UtensilsCrossed,
  'Lunch': Sandwich,
  'Café': CupSoda,
  'Coffee': Coffee,
  'Bakery': Croissant,
  'Takeaway': ShoppingBag,
  'Bars': Beer,
};

const GENERIC_ICON = Tag;

function itemText(item, field, isEnglish) {
  return (isEnglish && item[`${field}_en`]) || item[field] || '';
}

// Format B: the published Structured Menu, exactly as the business typed it (never translated). Pill filters as before.
function StructuredMenuView({ menu, photosAvailable, onShowPhotos }) {
  const { locale, t } = useLocalization();
  const isEnglish = locale !== 'nl';
  const [activeCategory, setActiveCategory] = useState('all');
  const categories = menu.categories;
  const sections = activeCategory === 'all' ? categories : categories.filter((c) => c.id === activeCategory);

  return (
    <div className="space-y-6" data-testid="menu-list-view">
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
        <div>
          <p className="text-sm font-bold text-navy">{t('A4.menu.public.updated', 'Menu list updated')}</p>
          <p className="text-xs text-muted-foreground">{t('A4.menu.public.approved_by', 'Approved by LocalGifts')}</p>
        </div>
      </div>

      {categories.length > 1 && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {[{ id: 'all', name: t('place.menu.all', 'All') }, ...categories].map((category) => {
            const Icon = category.id === 'all' ? Tag : (CATEGORY_ICONS[category.name] ?? Tag);
            const isActive = activeCategory === category.id;
            return (
              <button
                key={category.id}
                type="button"
                onClick={() => setActiveCategory(category.id)}
                aria-pressed={isActive}
                className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  isActive ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-muted-foreground hover:bg-muted'
                }`}
              >
                <Icon className="size-3.5" aria-hidden="true" />
                {category.name}
              </button>
            );
          })}
        </div>
      )}

      <AnimatePresence mode="wait">
        <motion.div
          key={activeCategory}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="space-y-8"
        >
          {sections.map((category) => {
            const Icon = CATEGORY_ICONS[category.name] ?? Tag;
            return (
              <section key={category.id}>
                <div className="mb-3 flex items-center gap-2.5">
                  <span className="flex size-8 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <h2 className="text-base font-extrabold text-navy">{category.name}</h2>
                  <span className="text-xs font-semibold text-muted-foreground">({category.items.length})</span>
                </div>
                <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {category.items.map((item) => {
                    const name = itemText(item, 'name', isEnglish);
                    const description = itemText(item, 'description', isEnglish);
                    return (
                      <li key={item.id} className="flex gap-3 rounded-2xl border border-border bg-card p-3 shadow-sm">
                        {item.image_url && (
                          <span className="relative size-20 shrink-0 overflow-hidden rounded-xl bg-muted">
                            <Image src={item.image_url} alt={name} fill sizes="80px" className="object-cover" unoptimized />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="line-clamp-2 text-sm font-bold text-navy">{name}</h3>
                            <span className="shrink-0 rounded-lg bg-primary/10 px-2 py-0.5 text-sm font-extrabold text-primary">{formatMenuPrice(item.price_cents)}</span>
                          </div>
                          {description && <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{description}</p>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </motion.div>
      </AnimatePresence>

      {photosAvailable && (
        <div className="rounded-2xl border border-border bg-muted/30 p-4">
          <p className="text-sm font-bold text-navy">{t('A4.menu.public.prefer_original', 'Prefer the original menu?')}</p>
          <p className="text-xs text-muted-foreground">{t('A4.menu.public.prefer_original_help', 'Photos for every category remain available as a second option.')}</p>
          <button type="button" onClick={onShowPhotos} className="mt-2 w-full rounded-xl border border-border bg-background py-2.5 text-sm font-bold text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">{t('A4.menu.public.view_photos', 'View menu photos')}</button>
        </div>
      )}
    </div>
  );
}

// Format A: the Photo Menu, one page at a time with category pills. Photos are shown whole, a menu is for reading.
function PhotoMenuView({ menu, placeName, listAvailable }) {
  const { t } = useLocalization();
  const [categoryIndex, setCategoryIndex] = useState(0);
  const [photoIndex, setPhotoIndex] = useState(0);
  const categories = menu.categories;
  const category = categories[categoryIndex] ?? categories[0];
  const photo = category.photos[photoIndex] ?? category.photos[0];
  const label = (c) => c.name || t('A4.menu.photos.uncategorized', 'Menu');
  const total = category.photos.length;
  const position = fill(t('A4.menu.public.photo_position', 'Photo {number} of {total}'), { number: Math.min(photoIndex + 1, total), total });

  return (
    <div className="space-y-3" data-testid="menu-photo-view">
      {categories.length > 1 && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0" role="group" aria-label={t('A4.menu.category', 'Category')}>
          {categories.map((c, index) => (
            <button
              key={c.name || 'menu'}
              type="button"
              aria-pressed={index === categoryIndex}
              onClick={() => { setCategoryIndex(index); setPhotoIndex(0); }}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${index === categoryIndex ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-background text-muted-foreground hover:bg-muted'}`}
            >
              {label(c)}
            </button>
          ))}
        </div>
      )}
      <div className="relative aspect-3/4 w-full overflow-hidden rounded-2xl border border-border bg-muted lg:aspect-4/3">
        <Image src={photo.url} alt={photo.alt || `${placeName ?? ''} ${label(category)} ${position}`.trim()} fill sizes="(min-width: 1024px) 640px, 100vw" className="object-contain" unoptimized />
      </div>
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span aria-live="polite">{position} · {label(category)}</span>
        {total > 1 && (
          <span className="flex gap-1">
            <button type="button" aria-label={t('A4.gallery.previous', 'Previous photo')} onClick={() => setPhotoIndex((i) => (i - 1 + total) % total)} className="flex size-9 items-center justify-center rounded-full border border-border text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"><ChevronLeft className="size-4" aria-hidden="true" /></button>
            <button type="button" aria-label={t('A4.gallery.next', 'Next photo')} onClick={() => setPhotoIndex((i) => (i + 1) % total)} className="flex size-9 items-center justify-center rounded-full border border-border text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"><ChevronRight className="size-4" aria-hidden="true" /></button>
          </span>
        )}
      </div>
      {!listAvailable && <p className="rounded-xl bg-muted/40 p-3 text-xs text-muted-foreground" data-testid="menu-photo-only-note">{t('A4.menu.public_photo_only', 'Menu photos are currently available. The menu list will appear after approval.')}</p>}
    </div>
  );
}

// `?tab=menu` of the public Store Page. The server decides which formats exist (BACKEND/lib/structuredMenu.js:selectPublicMenuFormats); a
// selector only appears when there really are two to choose from, so a Menu list that does not exist can never be picked.
export function PlaceMenuTab({ placeId, placeName }) {
  const { t } = useLocalization();
  const [format, setFormat] = useState(null);
  const { data: menu, isLoading, isError } = useQuery({
    queryKey: ['place-menu', placeId],
    queryFn: () => lgCustomerApi.locationMenu(placeId).then((r) => r.data),
    enabled: !!placeId,
    retry: false,
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-9 w-2/3 rounded-full" />
        {[1, 2, 3].map((i) => <Skeleton key={i} className="h-24 w-full rounded-2xl" />)}
      </div>
    );
  }

  const formats = menu?.formats ?? [];
  if (isError || formats.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-border/60 bg-muted/20 px-4 py-14 text-center" data-testid="menu-empty">
        <Utensils className="size-9 text-muted-foreground/40" aria-hidden="true" />
        <p className="text-sm font-medium text-muted-foreground">{t('place.menu.empty', 'No menu or prices available yet.')}</p>
      </div>
    );
  }

  const active = formats.includes(format) ? format : formats[0];
  const labels = { photos: t('A4.menu.photo_view', 'Menu photos'), list: t('A4.menu.list_view', 'Menu list') };

  return (
    <div className="space-y-4">
      {formats.length > 1 && (
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-extrabold text-navy">{t('A4.menu.public.choose', 'Choose how to view the menu')}</h2>
            <span className="shrink-0 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">{t('A4.menu.public.available', 'Available')}</span>
          </div>
          <div className="mt-3 flex gap-2" role="group" aria-label={t('A4.menu.public.choose', 'Choose how to view the menu')} data-testid="menu-format-selector">
            {formats.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={active === value}
                onClick={() => setFormat(value)}
                className={`rounded-full border px-4 py-1.5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${active === value ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-background text-muted-foreground hover:bg-muted'}`}
              >
                {labels[value]}
              </button>
            ))}
          </div>
        </div>
      )}
      {active === 'photos' && <PhotoMenuView menu={menu.photo_menu} placeName={placeName} listAvailable={formats.includes('list')} />}
      {active === 'list' && <StructuredMenuView menu={menu.structured_menu} photosAvailable={formats.includes('photos')} onShowPhotos={() => setFormat('photos')} />}
    </div>
  );
}
