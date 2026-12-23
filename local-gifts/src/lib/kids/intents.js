/**
 * LocalGifts for Kids, Home "Help me choose" (brief P01, copy home.intent.*): each intent opens an existing screen, never a second
 * matching engine. The first four filter Kids Discover with the existing category filter (the server keeps every result inside the
 * approved Kids catalogue); "surprise" opens Kids Give (step 1: who to surprise); "inspire" opens Kids Discover with no filter (diverse safe results).
 * `categories` = values of the existing Discover category filter (gifts.category); `href` = the regular path, opened in the Kids world.
 */
export const KIDS_INTENTS = [
  { key: 'do', labelKey: 'kids.home.intent.do', fallback: 'Do something fun', emoji: '🚀', categories: ['experiences'] },
  // Making something: creative workshops (experiences) and craft / toy shops.
  { key: 'make', labelKey: 'kids.home.intent.make', fallback: 'Make something lovely', emoji: '🎨', categories: ['experiences', 'shops'] },
  { key: 'eat', labelKey: 'kids.home.intent.eat', fallback: 'Have a tasty treat', emoji: '🍦', categories: ['eat_drink'] },
  { key: 'gifts', labelKey: 'kids.home.intent.gifts', fallback: 'Find a gift', emoji: '🎁', categories: ['shops'] },
  { key: 'give', labelKey: 'kids.home.intent.give', fallback: 'Surprise someone', emoji: '💌', href: '/give' },
  { key: 'inspire', labelKey: 'kids.home.intent.inspire', fallback: 'Show me some ideas', emoji: '✨', categories: [] },
];

/** The regular path an intent opens (Discover with its category filter in the URL, or Give step 1). */
export function intentPath(intent) {
  if (intent.href) return intent.href;
  return intent.categories.length ? `/discover?category=${intent.categories.join(',')}` : '/discover';
}
