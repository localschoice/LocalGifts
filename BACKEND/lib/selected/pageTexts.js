/**
 * Selected Haarlem 30: the ideas-page questions, answers and buttons, editable in Admin (client, 31 Dec 2026). One set for all
 * businesses, in two forms: `plural` (jullie, used by most businesses) and `single` (jij, invitations with invitation.single).
 * Stored in site_settings under `selected_page_texts`; the page gets the form it needs as V.texts (see render.js and app.js).
 *
 * These texts are not part of a record's revision, so changing them never retires links already sent: open pages show the new texts.
 * Markup kept deliberately small: **text** is bold, a blank line starts a new paragraph, {vraag} inserts the business's own question.
 */
export const PAGE_TEXT_FIELDS = Object.freeze([
  { key: 'ribbon', label: 'Gift ribbon', multiline: true, max: 400 },
  { key: 'faq1_title', label: 'Question 1', max: 120 },
  { key: 'faq1_body', label: 'Answer 1', multiline: true, max: 1500 },
  { key: 'faq2_title', label: 'Question 2', max: 120 },
  { key: 'faq2_body', label: 'Answer 2', multiline: true, max: 1500 },
  { key: 'btn_both', label: 'Button, both ideas chosen', max: 60 },
  { key: 'btn_one', label: 'Button, one idea chosen', max: 60 },
  { key: 'btn_call', label: 'Button, no idea chosen', max: 60 },
  { key: 'pick', label: 'Checkbox under each idea', max: 60 },
]);

export const PAGE_TEXT_FORMS = Object.freeze(['plural', 'single']);

const DAYS = 'De dagen en tijden zijn vrij te kiezen, bijvoorbeeld dinsdag van 12.00 tot 14.00 uur of woensdag van 16.00 tot 18.00 uur. De feestdag zelf houden we desgewenst vrij.';
const WHY = 'Juist rond bijzondere dagen pakken lokale ondernemers uit. Daarom brengen we al het moois van Haarlem samen op één plek, het hele jaar door.';
const BUTTONS = { btn_both: 'Beide ideeën bespreken', btn_one: 'Dit idee bespreken', btn_call: 'Eerst even bellen', pick: 'Dit idee bespreken' };

// The client's own wording (public/selected/static/app.js, 30 Dec 2026 package).
export const DEFAULT_PAGE_TEXTS = Object.freeze({
  plural: Object.freeze({
    ribbon: '**LocalGifts betaalt de cadeaus**, de opnames, de montage en de promotie. Jullie bepalen zelf welke momenten passen.',
    faq1_title: 'Wat vragen we van jullie?',
    faq1_body: `Samen bepalen we het cadeau, de prijs en een rustig moment voor de opnames. Jullie hoeven zelf niet in beeld. {vraag}\n\n${DAYS}`,
    faq2_title: 'Waarom LocalGifts?',
    faq2_body: `${WHY}\n\nWe stemmen vooraf af wat we filmen. Jullie krijgen de video en tekst eerst te zien. Pas na jullie akkoord delen we ze.`,
    ...BUTTONS,
  }),
  single: Object.freeze({
    ribbon: '**LocalGifts betaalt de cadeaus**, de opnames, de montage en de promotie. Jij bepaalt zelf welke momenten passen.',
    faq1_title: 'Wat vragen we van jou?',
    faq1_body: `Samen bepalen we het cadeau, de prijs en een rustig moment voor de opnames. Je hoeft zelf niet in beeld. {vraag}\n\n${DAYS}`,
    faq2_title: 'Waarom LocalGifts?',
    faq2_body: `${WHY}\n\nWe stemmen vooraf af wat we filmen. Je krijgt de video en tekst eerst te zien. Pas na jouw akkoord delen we ze.`,
    ...BUTTONS,
  }),
});

export class PageTextError extends Error {
  constructor(form, field, code) {
    super(`${form}.${field}: ${code}`);
    this.form = form;
    this.field = field;
    this.code = code;
  }
}

const tidy = (value, multiline) => {
  const text = String(value ?? '').replace(/\r\n?/g, '\n');
  return multiline
    ? text.split('\n').map((line) => line.replace(/[ \t]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim()
    : text.replace(/\s+/g, ' ').trim();
};

/** Validates Admin input: both forms, every field required (an empty button or question would break the page). */
export function normalizePageTexts(input = {}) {
  const out = {};
  for (const form of PAGE_TEXT_FORMS) {
    out[form] = {};
    for (const { key, multiline, max } of PAGE_TEXT_FIELDS) {
      const value = tidy(input?.[form]?.[key], multiline);
      if (!value) throw new PageTextError(form, key, 'required');
      if (value.length > max) throw new PageTextError(form, key, 'too_long');
      out[form][key] = value;
    }
  }
  return out;
}

/** Stored value merged over the defaults per field, so a missing or broken field never empties the page. */
export function pageTextsOrDefault(stored) {
  const out = {};
  for (const form of PAGE_TEXT_FORMS) {
    out[form] = {};
    for (const { key, multiline, max } of PAGE_TEXT_FIELDS) {
      const value = tidy(stored?.[form]?.[key], multiline);
      out[form][key] = value && value.length <= max ? value : DEFAULT_PAGE_TEXTS[form][key];
    }
  }
  return out;
}

export const textsForInvitation = (texts, invitation) => (invitation?.single ? texts.single : texts.plural);
