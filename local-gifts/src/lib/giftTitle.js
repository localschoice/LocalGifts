/** A Gift's title in the viewer's language, falling back to the other language when only one was filled in. */
export const giftTitle = (gift, locale) => (locale === 'en' ? gift?.title_en || gift?.title_nl : gift?.title_nl || gift?.title_en) || '';
