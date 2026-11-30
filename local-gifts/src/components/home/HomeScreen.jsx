'use client';

/**
 * Home — Review #2, "Approved Home page" (client's 8 Oct Home PDF/mock).
 *
 * Section order (fixed by the mock): hero → Why LocalGifts → categories →
 * How it works → Popular Gifts → Help me choose → For businesses → footer.
 * The five-item bottom nav is the shell's own (BottomNav), untouched.
 *
 * Everything is real and reuses what already exists:
 *   - Location — the SAME `discoverStore` reference point Discover/Places
 *     use. The pill (rendered in TopNav on this route, see TopNav.jsx) opens
 *     LocationSheet, whose city list is database-driven
 *     (`GET /api/lg/cities`) plus "Near me". Changing it re-queries Popular
 *     Gifts below and carries into Discover/Places. No Home search (removed
 *     per the brief).
 *   - Hero CTAs — "Help me choose" → the real Give flow (`/give`),
 *     "Discover on my own" → `/discover`.
 *   - Categories — the live, admin-managed taxonomy (`GET /api/categories`,
 *     `useBrowsableCategories`); each tile shows the category's own
 *     `image_url` (the approved illustration, uploaded in Admin) and routes
 *     into Discover's real category filter. Falls back to the category's
 *     icon only when no image has been uploaded yet. The four known
 *     categories (shops / eat_drink / experiences / services_care) always
 *     show the inline SVG from CategoryIllustrations.jsx instead (client
 *     24 Nov 2026 category-colours mockup).
 *   - Gift rows — only the two #37 carousels (HomeCarousels). The old
 *     "Featured Gifts" row was removed (client 30 Nov 2026, Additional
 *     tasks #1): no fallback row, no placeholder when both are hidden.
 *   - Imagery — /home/hero-haarlem.jpg, /home/why-{1..3}.jpg and
 *     /home/step-{1..3}.jpg are the approved photos; swap the files to
 *     update them, no code change needed.
 */
import Link from 'next/link';
import { BRAND_PAGE_HREFS, HOW_IT_WORKS_HREF } from '@/lib/brandPages';
import { categoryColor } from '@/lib/categoryColors';
import { CategoryIllustration, hasCategoryIllustration } from '@/components/home/CategoryIllustrations';
import Image from 'next/image';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'motion/react';
import {
  ChevronRight, ArrowRight, Compass, Utensils, Ticket, ShoppingBag, Sparkles, Gift as GiftIcon, Sprout,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useDiscoverStore } from '@/stores/discoverStore';
import { useEnsureDefaultReferenceLocation } from '@/hooks/useDiscover';
import { useBrowsableCategories } from '@/hooks/useMainCategories';
import { geocodeApi } from '@/services/api';
import { useHaarlemCoastCitiesQuery } from '@/hooks/useCustomerProfile';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { useLocalization } from '@/providers/LocalizationProvider';
import { selectionDisplayLabel } from '@/lib/headerLocation';
import { isAreaSelection } from '@/lib/regionSelection';
import { HomeFooter } from './HomeFooter';
import { HomeCarousels } from './HomeCarousels';

// Fallback only — used while a category has no uploaded illustration yet.
const CATEGORY_ICONS = {
  shops: ShoppingBag,
  eat_drink: Utensils,
  experiences: Ticket,
  services_care: Sparkles,
};

// 26 Oct review (item 3): "Great things happen locally" - three cards. The photos are the client's approved images with the
// baked-in text panel cropped away, so the text below stays real, searchable and translatable (NL/EN).
const WHY_CARDS = [
  { n: 1, image: '/home/why-concept.jpg' },
  { n: 2, image: '/home/why-everyone.jpg' },
  { n: 3, image: '/home/why-gift-your-way.jpg' },
];

// 26 Oct review (item 3): "Three simple steps from discovering to enjoying".
const STEPS = [
  { n: 1, image: '/home/how-discover.jpg', key: 'discover' },
  { n: 2, image: '/home/how-choose.jpg', key: 'choose' },
  { n: 3, image: '/home/how-enjoy.jpg', key: 'enjoy' },
];

// Client 24 Nov 2026 "Homepage category colours" mockup, colours sampled from the PDF (25 Nov 2026): card tint, the lighter
// illustration panel and the round arrow button per category; the chevron itself is navy on all four. Other categories fall back to
// the shared category colours.
const HOME_CATEGORY_LOOK = {
  shops: { card: 'bg-[#FCEDED] hover:bg-[#FAE3E3]', panel: 'bg-[#FEF3F3]', arrow: 'bg-[#FCD0D3]' },
  eat_drink: { card: 'bg-[#EEF9EE] hover:bg-[#E4F4E5]', panel: 'bg-[#F4FBF4]', arrow: 'bg-[#D7F3DB]' },
  experiences: { card: 'bg-[#FEF2E2] hover:bg-[#FDEAD3]', panel: 'bg-[#FEF6EC]', arrow: 'bg-[#FEDEB3]' },
  services_care: { card: 'bg-[#EBF5FE] hover:bg-[#E0EFFC]', panel: 'bg-[#F2F9FE]', arrow: 'bg-[#C9EAFD]' },
};
function homeCategoryLook(giftCategory) {
  const own = HOME_CATEGORY_LOOK[giftCategory];
  if (own) return own;
  const c = categoryColor(giftCategory);
  return { card: c.tint, panel: 'bg-white/60', arrow: c.arrow };
}

const REVEAL_VIEWPORT = { once: true, margin: '-80px' };
const fadeUp = {
  hidden: { opacity: 0, y: 24 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: 'easeOut' } },
};
const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.08 } },
};

function SectionHeader({ title, subtitle, seeAllHref, seeAllLabel, t }) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-xl font-extrabold leading-tight text-navy lg:text-2xl">{title}</h2>
        {subtitle && <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {seeAllHref && (
        <Link href={seeAllHref} className="flex shrink-0 items-center gap-0.5 pb-0.5 text-sm font-semibold text-primary">
          {seeAllLabel ?? t('home.see_all', 'See all')} <ChevronRight className="size-4" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}

export function HomeScreen() {
  const { t, locale } = useLocalization();
  const router = useRouter();
  const store = useDiscoverStore();
  useEnsureDefaultReferenceLocation();

  // Review 16 Oct: the top location bar keeps the street address, but the Gifts section names only the CITY ("Popular Gifts in Haarlem").
  // An address label ends in "<postcode> <city>" (e.g. "Drilsmaplein 14B, 2032 VT Haarlem"): that city is used. In another address
  // format (e.g. "14B, Drilsmaplein, Schalkwijk, Haarlem, Noord-Holland, Nederland") the platform city named in the label is used.
  // Only if neither works does it fall back to the platform city nearest the coordinates (the resolver business sign-up uses).
  // A plain place or city name (no digits, no commas) is already a city and is used as it is.
  const refLabel = store.referencePoint?.label;
  const refLat = store.referencePoint?.lat;
  const refLng = store.referencePoint?.lng;
  const labelIsAddress = !!refLabel && !isAreaSelection(store.referencePoint) && (/\d/.test(refLabel) || refLabel.includes(','));
  const { data: platformCities } = useHaarlemCoastCitiesQuery();
  const parts = labelIsAddress ? refLabel.split(',').map((x) => x.trim().toLowerCase()) : [];
  const cityInLabel = labelIsAddress
    ? refLabel.match(/(?:^|,\s*)\d{4}\s?[A-Za-z]{2}\s+([^,]+?)\s*$/)?.[1] ?? (platformCities ?? []).find((c) => parts.includes(c.name.toLowerCase()))?.name ?? null
    : null;
  const { data: nearestCity } = useQuery({
    queryKey: ['home-nearest-city', refLat, refLng],
    queryFn: () => geocodeApi.nearestCity(refLat, refLng).then((r) => r.data),
    enabled: labelIsAddress && !cityInLabel && !!platformCities && Number.isFinite(refLat) && Number.isFinite(refLng),
    staleTime: Infinity,
  });
  // 30 Nov 2026: a region / place selection reads as the header does ("Regio Haarlem", "Haarlem +2").
  const locationLabel = isAreaSelection(store.referencePoint) ? selectionDisplayLabel(store.referencePoint, t) : labelIsAddress ? cityInLabel ?? nearestCity?.name ?? null : refLabel;
  const { data: browsableCategories, isLoading: categoriesLoading } = useBrowsableCategories();

  function goToCategory(giftCategory) {
    useDiscoverStore.setState({ categories: [giftCategory], subcategories: [] });
    router.push('/discover');
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-7 px-4 pb-24 pt-1 lg:max-w-5xl lg:gap-10 lg:px-8 lg:pt-0 lg:pb-24">
      {/* #37 (24 Nov 2026): the seasonal + evergreen Gift carousels (Admin-picked LIVE Gifts) at the top of Home, per the approved
          mockup. The seasonal row only while its campaign runs (Admin "active" + its yearly date window, Amsterdam date, decided by
          the server); the evergreen row always. A row without an eligible Gift is not rendered (30 Nov 2026: no Featured fallback). */}
      <HomeCarousels referencePoint={store.referencePoint} />

      {/* Hero (26 Oct review, "Home 1.0" mock): full-width night photo, headline at the bottom, two buttons side by side. */}
      <motion.section
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: 'easeOut' }}
        data-testid="home-hero"
        className="relative -mx-4 flex min-h-[calc(100svh-9.5rem)] flex-col justify-end overflow-hidden bg-[#0b0d1a] px-5 pb-7 pt-24 lg:mx-[calc(50%_-_50vw)] lg:min-h-[calc(100svh-4rem)] lg:px-0 lg:pb-20"
      >
        <Image
          src="/home/hero-haarlem.jpg"
          alt=""
          fill
          priority
          sizes="100vw"
          className="object-cover object-[68%_center] lg:object-[50%_40%]"
          unoptimized
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-transparent lg:bg-gradient-to-r lg:from-black/85 lg:via-black/50 lg:to-transparent" />

        <div className="relative z-10 max-w-xl lg:mx-auto lg:w-full lg:max-w-5xl lg:px-8">
          <div className="lg:max-w-xl">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/90">{t('home.v2.hero_eyebrow', 'LOCAL BUSINESSES. SPECIAL GIFTS.')}</p>
          <h1 className="mt-3 text-[38px] font-extrabold leading-[1.05] tracking-tight text-white lg:text-6xl">
            {t('home.v2.hero_title_a', 'The best things are')}{' '}
            <span className="text-primary">{t('home.v2.hero_title_b', 'closer')}</span>{' '}
            {t('home.v2.hero_title_c', 'than you think.')}
          </h1>
          <p className="mt-4 text-[15px] leading-snug text-white/90 lg:text-lg">
            {t('home.v2.hero_body', 'Discover Gifts from local businesses. From a little treat to a memorable experience. For yourself, to enjoy together, or to surprise someone special.')}
          </p>
          <div className="mt-6 grid grid-cols-2 gap-3">
            <Button size="lg" className="h-14 justify-center gap-2 rounded-full px-3 font-bold" onClick={() => router.push('/discover')}>
              {t('home.v2.explore_gifts', 'Explore Gifts')} <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="h-14 justify-center gap-2 rounded-full border-2 border-white bg-transparent px-3 font-bold text-white hover:bg-white/15 hover:text-white"
              onClick={() => router.push('/give/wish')}
            >
              {t('home.help_me_choose', 'Help me choose')} <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
          </div>
        </div>
      </motion.section>

      {/* Why LocalGifts - "Great things happen locally" (26 Oct review, item 3): three photo cards, then the Local impact note. */}
      <motion.section variants={staggerContainer} initial="hidden" whileInView="visible" viewport={REVEAL_VIEWPORT} className="space-y-4" data-testid="home-why">
        <motion.div variants={fadeUp} className="space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary">{t('home.v2.why_label', 'WHY LOCALGIFTS?')}</p>
          <h2 className="text-2xl font-extrabold leading-tight text-navy lg:text-3xl">{t('home.v2.why_heading', 'Great things happen locally.')}</h2>
          <p className="max-w-xl text-sm text-muted-foreground lg:text-base">{t('home.v2.why_subtitle', 'You don’t have to go far to discover something special. See what your neighbourhood has to offer.')}</p>
        </motion.div>
        <div className="grid gap-3 lg:grid-cols-3 lg:gap-5">
          {WHY_CARDS.map((item) => (
            <motion.article key={item.n} variants={fadeUp} data-testid="home-why-card" className="relative flex overflow-hidden rounded-2xl bg-[#FDF6F5] ring-1 ring-black/5 transition-shadow focus-within:ring-2 focus-within:ring-primary hover:shadow-md lg:flex-col">
              <div className="relative w-[44%] shrink-0 lg:aspect-[4/3] lg:w-full">
                <Image src={item.image} alt="" aria-hidden="true" fill sizes="(min-width: 1024px) 33vw, 44vw" loading="lazy" className="object-cover" />
              </div>
              <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 p-3.5 lg:p-5">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-primary">{t(`home.v2.why${item.n}.label`, '')}</p>
                <h3 className="text-[17px] font-extrabold leading-tight text-navy lg:text-xl">{t(`home.v2.why${item.n}.title`, '')}</h3>
                <p className="text-[12.5px] leading-snug text-muted-foreground lg:text-sm">{t(`home.v2.why${item.n}.body`, '')}</p>
                {/* Homepage 6 blocks V3 (30 Nov 2026): a red CTA line per card; the whole card still opens its brand page (stretched link).
                    Local impact below stays as it is. */}
                <Link href={BRAND_PAGE_HREFS[item.n - 1]} className="mt-0.5 inline-flex w-fit items-center gap-0.5 text-[13px] font-bold text-primary after:absolute after:inset-0 focus-visible:outline-none lg:text-sm" data-testid="home-why-link">
                  {t(`home.v2.why${item.n}.cta`, '')}
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Link>
              </div>
            </motion.article>
          ))}
        </div>

        <motion.div variants={fadeUp} data-testid="home-impact" className="flex items-start gap-4 rounded-2xl bg-[#EEF3E8] p-5 lg:items-center lg:p-6">
          <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-[#DDE7D2]">
            <Sprout className="size-7 text-[#4F7A3A] dark:text-[#A9CF8F]" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#4F7A3A] dark:text-[#A9CF8F]">{t('home.v2.impact_label', 'LOCAL IMPACT')}</p>
            <h3 className="mt-0.5 text-lg font-extrabold leading-tight text-navy lg:text-xl">{t('home.v2.impact_title', 'Something great for you. Something good for your community.')}</h3>
            <p className="mt-1.5 text-[13px] leading-snug text-muted-foreground lg:text-sm">{t('home.v2.impact_body', 'Behind every local business are people with passion and ideas. Shopping local supports them and helps your community thrive.')}</p>
          </div>
        </motion.div>
      </motion.section>

      {/* Categories — live taxonomy; each tile shows its own uploaded illustration. */}
      {(categoriesLoading || browsableCategories?.length > 0) && (
        <motion.section variants={staggerContainer} initial="hidden" whileInView="visible" viewport={REVEAL_VIEWPORT} className="space-y-3">
          <SectionHeader title={t('home.v2.browse_category', 'Browse by category')} seeAllHref="/discover" seeAllLabel={t('home.see_all', 'See all')} t={t} />
          <div className="grid auto-rows-fr grid-cols-2 gap-3 lg:grid-cols-4">
            {categoriesLoading
              ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-44 w-full rounded-3xl" />)
              : browsableCategories.map((category) => {
                  const Icon = CATEGORY_ICONS[category.giftCategory];
                  const color = categoryColor(category.giftCategory);
                  const look = homeCategoryLook(category.giftCategory);
                  return (
                    <motion.button
                      key={category.id}
                      // Own reveal (not the parent's variants): these tiles mount
                      // after the categories query resolves, by which point the
                      // parent has already played its stagger and would leave
                      // late children stuck at opacity 0.
                      initial={{ opacity: 0, y: 16 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={REVEAL_VIEWPORT}
                      transition={{ duration: 0.4, ease: 'easeOut' }}
                      whileTap={{ scale: 0.96 }}
                      type="button"
                      onClick={() => goToCategory(category.giftCategory)}
                      data-testid="home-category-card" data-category={category.giftCategory} className={`flex h-full flex-col rounded-3xl p-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${look.card}`}
                    >
                      <span className={`flex h-24 w-full items-center justify-center rounded-2xl lg:h-32 ${look.panel}`}>
                        {hasCategoryIllustration(category.giftCategory) ? (
                          // Client 24 Nov 2026: the four known categories always show the mockup's own illustration.
                          <CategoryIllustration category={category.giftCategory} className="h-full w-full" />
                        ) : category.image_url ? (
                          <span className="relative block h-20 w-28 lg:h-28 lg:w-36">
                            <Image src={category.image_url} alt="" fill sizes="144px" className="object-contain mix-blend-multiply" unoptimized />
                          </span>
                        ) : (
                          Icon && <Icon className={`size-10 ${color.icon}`} aria-hidden="true" />
                        )}
                      </span>
                      {/* Mockup: the name on its own full-width line (so "Diensten & Zorg" fits one line), the description below, the
                          arrow at the bottom right next to the description's last line. */}
                      <span className="mt-2.5 flex w-full flex-1 flex-col px-1 text-left">
                        <span className="block text-[15px] font-extrabold leading-tight tracking-[-0.01em] text-navy max-[359px]:text-[14px]" data-testid="home-category-name">{category.name}</span>
                        <span className="mt-0.5 flex flex-1 items-end justify-between gap-1.5">
                          <span className="min-w-0 self-start text-[12.5px] leading-snug text-muted-foreground">{category.description}</span>
                          <span className={`flex size-8 shrink-0 items-center justify-center rounded-full text-navy ${look.arrow}`} data-testid="home-category-arrow"><ChevronRight className="size-4" strokeWidth={2.5} aria-hidden="true" /></span>
                        </span>
                      </span>
                    </motion.button>
                  );
                })}
          </div>
        </motion.section>
      )}

      {/* How LocalGifts works - three steps (MASTER V4, 26 Nov 2026): every card and the CTA open the dedicated page. */}
      <motion.section variants={staggerContainer} initial="hidden" whileInView="visible" viewport={REVEAL_VIEWPORT} className="space-y-4" data-testid="home-how">
        {/* Homepage 6 blocks V3 (30 Nov 2026): title + subtitle only, no uppercase label above them. */}
        <motion.div variants={fadeUp} className="space-y-1">
          <h2 className="text-2xl font-extrabold leading-tight text-navy lg:text-3xl">{t('hiw.home.title', 'Three simple steps to a special moment.')}</h2>
          <p className="max-w-xl text-sm text-muted-foreground lg:text-base">{t('hiw.home.sub', '')}</p>
        </motion.div>
        <div className="grid gap-3 lg:grid-cols-3 lg:gap-5">
          {STEPS.map((step) => (
            <motion.article key={step.n} variants={fadeUp} data-testid="home-how-step" className="relative flex overflow-hidden rounded-2xl bg-[#FDF6F5] ring-1 ring-black/5 transition-shadow hover:shadow-md lg:flex-col">
              <div className="relative w-[40%] shrink-0 lg:aspect-[4/3] lg:w-full">
                <Image src={step.image} alt="" aria-hidden="true" fill sizes="(min-width: 1024px) 33vw, 40vw" loading="lazy" className="object-cover" />
              </div>
              <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 p-3.5 lg:p-5">
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary">{t(`hiw.home.${step.key}.label`, '')}</p>
                <h3 className="text-[17px] font-extrabold leading-tight text-navy lg:text-xl">
                  <Link href={HOW_IT_WORKS_HREF} className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-primary" data-testid="home-how-link">
                    {t(`hiw.home.${step.key}.title`, '')}
                  </Link>
                </h3>
                <p className="text-[12.5px] leading-snug text-muted-foreground lg:text-sm">{t(`hiw.home.${step.key}.body`, '')}</p>
              </div>
            </motion.article>
          ))}
        </div>
        <motion.div variants={fadeUp}>
          <Link href={HOW_IT_WORKS_HREF} data-testid="home-how-cta" className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-5 py-2.5 text-sm font-bold text-primary ring-1 ring-primary/30 transition-colors hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            {t('hiw.home.cta', 'How LocalGifts works')}
            <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
        </motion.div>
      </motion.section>

      {/* Help me choose banner (client 30 Nov 2026, "Help me choose banner FINAL"): one heading, body and a red CTA on the left, the square
          gift image on the right, no uppercase label. The banner colour is the photo's own pale pink, so photo and card read as one.
          `theme-light` keeps that pink (and the navy text on it) in dark mode as well, as for other photo art. */}
      <motion.section
        variants={fadeUp}
        initial="hidden"
        whileInView="visible"
        viewport={REVEAL_VIEWPORT}
        data-testid="home-assistant"
        className="theme-light flex items-center gap-3 overflow-hidden rounded-2xl bg-[#FDE4E3] sm:gap-6"
      >
        <div className="min-w-0 flex-1 py-4 pl-4 sm:py-7 sm:pl-7 lg:pl-10">
          <h2 className="text-balance text-[18px] font-extrabold leading-tight text-navy sm:text-[28px]" data-testid="home-assistant-title">{t('home.assistant_title', 'Need help choosing a gift?')}</h2>
          <p className="mt-1.5 text-[13px] leading-snug text-foreground/75 sm:mt-2 sm:text-base" data-testid="home-assistant-body">{t('home.assistant_body', 'Pick an occasion and tell us what they like. We’ll suggest local gifts that fit.')}</p>
          {/* Step 1 of the existing Give flow (/give/wish), as the hero's "Help me choose". */}
          <Button size="lg" className="mt-3 h-10 w-fit max-w-full gap-1 rounded-full px-3 text-[13px] font-semibold min-[360px]:gap-1.5 min-[360px]:px-4 min-[360px]:text-sm sm:mt-5 sm:h-11 sm:px-6 sm:text-base" onClick={() => router.push('/give/wish')} data-testid="home-assistant-cta">
            {t('home.help_me_choose', 'Help me choose')} <ArrowRight className="size-4" aria-hidden="true" />
          </Button>
        </div>
        <div className="relative aspect-square w-[34%] max-w-[15rem] shrink-0 self-center min-[360px]:w-[38%] sm:w-56 lg:w-60" data-testid="home-assistant-image">
          <Image src="/home/help-choose-gift.jpg" alt="" aria-hidden="true" fill sizes="(min-width: 640px) 240px, 38vw" loading="lazy" className="object-contain" />
        </div>
      </motion.section>

      <motion.section
        variants={fadeUp}
        initial="hidden"
        whileInView="visible"
        viewport={REVEAL_VIEWPORT}
        data-testid="home-business"
        className="relative overflow-hidden rounded-2xl bg-[#101622]"
      >
        <div className="absolute inset-y-0 right-0 w-[44%] [clip-path:ellipse(100%_85%_at_100%_50%)] sm:aspect-[474/404] sm:w-auto sm:[clip-path:none]">
          <Image src="/home/banner-business.jpg" alt="" aria-hidden="true" fill sizes="(min-width: 640px) 260px, 44vw" loading="lazy" className="object-cover object-right" />
        </div>
        <div className="relative max-w-[56%] p-4 sm:max-w-[58%] sm:p-7">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/70">{t('home.business_label', 'FOR BUSINESSES')}</p>
          <h2 className="mt-1 text-balance text-lg font-extrabold leading-tight text-white sm:text-[28px]">{t('home.business_title', 'Turn your business into a gift')}</h2>
          <p className="mt-1.5 text-[13px] leading-snug text-white/75 sm:text-base">{t('home.business_body', 'Reach new customers and sell your own digital gifts via LocalGifts.')}</p>
          <Button variant="outline" size="sm" className="mt-3 h-10 w-fit gap-2 rounded-full border-2 border-white bg-transparent px-5 text-sm font-semibold text-white hover:bg-white/15 hover:text-white sm:mt-4 sm:h-11" onClick={() => router.push('/business')}>
            {t('home.for_businesses', 'Get started')} <ArrowRight className="size-4" aria-hidden="true" />
          </Button>
        </div>
      </motion.section>

      <HomeFooter />
    </div>
  );
}
