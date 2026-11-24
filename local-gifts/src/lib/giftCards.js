/**
 * LocalGifts 1.0 section 6 + A1 - pure helpers for the Gift Card templates (data from GET /api/lg/card-templates, managed in Admin).
 * No React, no I/O: which template is suggested, which title / subtitle / message it suggests in the viewer's language, and how the text fits.
 */
export const CARD_TITLE_MAX = 60;
export const CARD_SUBTITLE_MAX = 60;
export const CARD_MESSAGE_MAX = 500;
/** The message page holds this many lines at its smallest size, counted as cardMessageLines does. Keep in step with BACKEND lg.cardTemplates.service.js. */
export const CARD_MESSAGE_MAX_LINES = 16;
export const CARD_SENDER_MAX = 50;
/** The template suggested for a direct purchase with no Moment and no occasion. */
export const DEFAULT_CARD_CODE = 'CARD09';

/** Clean-art files of a card; art_version folders are never overwritten, so a sold card keeps its art. */
export function cardArtUrl(artVersion, code, file) {
  return `/greeting-cards/${artVersion}/${code}/${file}`;
}

/** Roughly how many lines a message takes on the message page: its own line breaks, plus wrapping at about 40 characters. */
export function cardMessageLines(message) {
  return (message ?? '').split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 40)), 0);
}

/** Front-cover title size in % of the card width: the longer the text, the smaller, so it stays inside the text area. */
export function cardTitleSize(title) {
  const n = (title ?? '').length;
  if (n <= 26) return 10.6;
  if (n <= 38) return 7.6;
  if (n <= 50) return 6.2;
  return 5.4;
}

/** Short titles break into two lines like the client's examples ("Ik denk / aan je"); longer ones use the card's text width. % of the card width. */
export function cardTitleWidth(title) {
  const n = (title ?? '').length;
  if (n <= 12) return 44;
  if (n <= 17) return 52;
  return n <= 20 ? 64 : 100;
}

/** Message size in % of the page width. */
export function cardMessageSize(message) {
  const lines = cardMessageLines(message);
  if (lines <= 6) return 4.3;
  if (lines <= 10) return 3.8;
  return 3.1;
}

/** A long message gets a larger panel over the art instead of tiny text or a scrollbar. */
export const isLongCardMessage = (message) => cardMessageLines(message) > 10;

/** The moment's top three first (in their order), then every other card: a moment recommends, it never restricts. */
export function orderCardsForMoment(templates, moment) {
  const codes = moment?.card_codes ?? [];
  const top = codes.map((code) => templates.find((t) => t.code === code)).filter(Boolean);
  return { top, rest: templates.filter((t) => !top.includes(t)) };
}

/** The moment that has this card as its first choice, so a card suggested by an occasion or Give opens on its own moment. */
export function momentOfCard(moments, code) {
  return moments?.find((m) => m.card_codes?.[0] === code) ?? null;
}

/** `field_nl` / `field_en` of an object in the viewer's language, falling back to the other one. */
export function localized(obj, field, locale) {
  if (!obj) return '';
  const nl = obj[`${field}_nl`];
  const en = obj[`${field}_en`];
  return (locale === 'en' ? en || nl : nl || en) || '';
}

/**
 * The suggestion for a purchase: an occasion wins (it is the specific one: Get Well Soon, Mother's Day), then the Give Moment, then the
 * neutral default. An occasion may carry its own title / subtitle / message; anything it leaves empty is inherited from the template.
 * Returns { template, title, subtitle, message } or null while there are no templates.
 */
export function resolveCardSuggestion(templates, { momentKey = null, occasion = null, locale = 'nl' } = {}) {
  if (!templates?.length) return null;
  let template = null;
  let override = null;
  if (occasion) {
    for (const t of templates) {
      const o = (t.occasions ?? []).find((x) => x.occasion_key === occasion);
      if (o) { template = t; override = o; break; }
    }
  }
  if (!template && momentKey) template = templates.find((t) => (t.moment_keys ?? []).includes(momentKey)) ?? null;
  if (!template) template = templates.find((t) => t.code === DEFAULT_CARD_CODE) ?? templates[0];
  const pick = (field) => localized(override, field, locale) || localized(template, field, locale);
  return { template, title: pick('title'), subtitle: pick('subtitle'), message: pick('message') };
}

/** The suggestion for one specific template (the buyer picked it by hand): the occasion's wording is kept only if it belongs to that template. */
export function suggestionForTemplate(templates, templateId, { occasion = null, locale = 'nl' } = {}) {
  const template = templates?.find((t) => t.id === templateId);
  if (!template) return null;
  const override = occasion ? (template.occasions ?? []).find((o) => o.occasion_key === occasion) ?? null : null;
  const pick = (field) => localized(override, field, locale) || localized(template, field, locale);
  return { template, title: pick('title'), subtitle: pick('subtitle'), message: pick('message') };
}
