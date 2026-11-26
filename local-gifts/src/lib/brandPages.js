// Brand pages (client pack MASTER V12, 24 Nov 2026). Hrefs in homepage-card order: 1 "Het concept" -> Ons verhaal,
// 2 "Voor iedereen" -> Om te geven én te beleven, 3 "Geef het op jouw manier" -> Geef het op jouw manier.
export const BRAND_PAGE_HREFS = ['/ons-verhaal', '/om-te-geven-en-te-beleven', '/geef-het-op-jouw-manier'];

// Discover's existing category deep link (useDiscoverUrlSync reads ?category= and ?subcategories=); the empty subcategories param
// clears a subcategory left over from an earlier visit to another category.
export function discoverCategoryHref(giftCategory) {
  return `/discover?category=${encodeURIComponent(giftCategory)}&subcategories=`;
}

// "How LocalGifts works" consumer page (MASTER V4, 26 Nov 2026): every homepage how-it-works card and its CTA open it.
export const HOW_IT_WORKS_HREF = '/hoe-localgifts-werkt';
