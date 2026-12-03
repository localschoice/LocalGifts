/**
 * Invite V2 (1 Dec 2026): one source of truth for an invitation's shape in the app. The editor, the preview, the guest page, the calendar
 * file and the Maps link all read the same draft / invitation object through these helpers.
 * Mirrors BACKEND/services/lg.invites.service.js (limits, fonts, emoji) - keep both in sync.
 */
export const MAX_LINES = 6;
export const MAX_GUESTS = 20;
export const CARD_UNITS = 320; // line sizes are card units: the front is 320 units wide

export const FONTS = [
  { key: 'script', family: "'LG Invite Script', 'Comic Sans MS', cursive" },
  { key: 'serif', family: "'LG Invite Serif', Georgia, serif", weight: 700 },
  { key: 'italic', family: "'LG Invite Elegant', Georgia, serif", style: 'italic' },
  { key: 'sans', family: "'LG Invite Sans', Arial, sans-serif", weight: 700, spacing: '0.12em' },
];
export const fontOf = (key) => FONTS.find((f) => f.key === key) ?? FONTS[3];
export const SIZES = [12, 13, 14, 16, 18, 20, 22, 24, 28, 32, 34, 36, 38, 40, 42, 44, 46, 48, 50, 52, 56, 60, 64];

export const EMOJIS = ['❤️', '🎉', '🎂', '🎁', '🥂', '🍽️', '☕', '🌸', '⭐', '🎈'];

// Background swatches (soft LocalGifts tints + two deep brand tones); any other colour via the colour input.
export const BG_COLORS = ['#F9E1DC', '#F8D9DD', '#FBE7D3', '#F4EBD0', '#F3E7D7', '#E3EEDF', '#E2E8F3', '#FFFFFF', '#1F2B4D', '#7A1424'];
export const TEXT_COLORS = ['#3A1F1D', '#9B1C2C', '#1F2B4D', '#FFFFFF', '#000000', '#B8860B'];

const HEX_RE = /^#[0-9A-Fa-f]{6}$/;
export const isHex = (v) => typeof v === 'string' && HEX_RE.test(v);

let seq = 0;
export const lineId = () => `l${Date.now().toString(36)}${(seq += 1).toString(36)}`;

/** Readable text on a background colour (for hints drawn over the card). */
export function isDark(hex) {
  if (!isHex(hex)) return false;
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.55;
}

export const formatLabel = (format, locale) => (locale === 'en' ? format?.label_en : format?.label_nl) || format?.label_nl || '';

/** A new draft from a format. The occasion preloads its approved text even though LG backgrounds are disabled (V2 #1). */
export function draftFromFormat(format, locale, senderName = '') {
  const lines = (locale === 'en' ? format?.lines_en : format?.lines_nl) ?? [];
  return {
    id: null,
    token: null,
    format_key: format?.key ?? null,
    locale: locale === 'en' ? 'en' : 'nl',
    title: formatLabel(format, locale),
    front: {
      mode: 'color', // V2: a custom background colour is selected by default
      bg_color: isHex(format?.bg_color) ? format.bg_color : '#F7F1E8',
      photo_url: null,
      lines: lines.slice(0, MAX_LINES).map((l) => ({ id: lineId(), text: l.text ?? '', font: l.font ?? 'sans', size: Number(l.size) || 24, color: isHex(l.color) ? l.color : '#3A1F1D' })),
    },
    message: (locale === 'en' ? format?.message_en : format?.message_nl) ?? '',
    sender_name: senderName,
    event_date: '',
    start_time: '',
    end_time: '',
    address: '',
    lat: null,
    lng: null,
    place_name: '',
    location_note: '',
    emoji: null, // V9 section 11 (3 Dec 2026): no default heart or other preset; only an emoji the organiser picks
    rsvp_enabled: false, // V2: off by default
    rsvp_deadline: '',
    rsvp_allow_guests: false, // V2: off by default
    wishlist_on: false, // V2: off by default
    wishlist_consent: false,
  };
}

/** Editor draft from a saved invitation (owner payload). */
export function draftFromInvite(inv) {
  return {
    id: inv.id,
    token: inv.token,
    format_key: inv.format_key ?? null,
    locale: inv.locale ?? 'nl',
    title: inv.title ?? '',
    front: {
      mode: inv.front?.mode === 'photo' ? 'photo' : 'color',
      bg_color: isHex(inv.front?.bg_color) ? inv.front.bg_color : '#F7F1E8',
      photo_url: inv.front?.photo_url ?? null,
      lines: (inv.front?.lines ?? []).map((l) => ({ ...l, id: lineId() })),
    },
    message: inv.message ?? '',
    sender_name: inv.sender_name ?? '',
    event_date: inv.event_date ?? '',
    start_time: inv.start_time ?? '',
    end_time: inv.end_time ?? '',
    address: inv.address ?? '',
    lat: inv.lat ?? null,
    lng: inv.lng ?? null,
    place_name: inv.place_name ?? '',
    location_note: inv.location_note ?? '',
    emoji: inv.emoji ?? null,
    rsvp_enabled: !!inv.rsvp_enabled,
    rsvp_deadline: inv.rsvp_deadline ?? '',
    rsvp_allow_guests: !!inv.rsvp_allow_guests,
    wishlist_on: !!inv.wishlist?.enabled,
    wishlist_consent: !!inv.wishlist?.enabled && !!inv.wishlist?.active, // globally revoked: consent again
  };
}

/** The request body for create / update (the server sanitizes again). */
export function payloadFromDraft(d) {
  return {
    format_key: d.format_key,
    locale: d.locale,
    title: d.title,
    front: { mode: d.front.mode, bg_color: d.front.bg_color, photo_url: d.front.photo_url, lines: d.front.lines.map(({ text, font, size, color }) => ({ text, font, size, color })) },
    message: d.message,
    sender_name: d.sender_name,
    event_date: d.event_date || null,
    start_time: d.start_time || null,
    end_time: d.start_time && d.end_time ? d.end_time : null,
    address: d.address || null,
    lat: d.address ? d.lat : null,
    lng: d.address ? d.lng : null,
    place_name: d.place_name,
    location_note: d.location_note,
    emoji: d.emoji,
    rsvp_enabled: d.rsvp_enabled,
    rsvp_deadline: d.rsvp_enabled ? d.rsvp_deadline || null : null,
    rsvp_allow_guests: d.rsvp_enabled && d.rsvp_allow_guests,
  };
}

/** Client-side checks before preview / save. Returns an i18n key or null. */
export function validateDraft(d) {
  if (!d.title?.trim()) return 'inv.validate.title';
  if (!d.front.lines.some((l) => l.text?.trim())) return 'inv.validate.lines';
  if (d.front.mode === 'photo' && !d.front.photo_url) return 'inv.validate.photo';
  if (d.rsvp_enabled && d.rsvp_deadline && d.event_date && d.rsvp_deadline > d.event_date) return 'inv.validate.deadline';
  if (d.wishlist_on && !d.wishlist_consent) return 'inv.wl.consent_needed';
  return null;
}

/** Draft / invitation -> the shape the card and the guest page render (the public payload shape). */
export function viewOf(d, { wishlistToken = null } = {}) {
  return {
    title: d.title,
    front: d.front,
    message: d.message || null,
    sender_name: d.sender_name || null,
    event_date: d.event_date || null,
    start_time: d.start_time || null,
    end_time: d.start_time && d.end_time ? d.end_time : null,
    address: d.address || null,
    lat: d.lat,
    lng: d.lng,
    place_name: d.place_name || null,
    location_note: d.location_note || null,
    emoji: d.emoji || null,
    lifecycle: 'active',
    rsvp: d.rsvp_enabled ? { enabled: true, deadline: d.rsvp_deadline || null, allow_guests: d.rsvp_allow_guests, open_new: true, open_edit: true, closed_reason: null } : { enabled: false },
    wishlist: d.wishlist_on ? { token: wishlistToken ?? 'preview' } : null,
  };
}

// ─── Dates, times, calendar, route ────────────────────────────────────────────────────────────────────────────────────────────────

const dateObj = (ymd) => (ymd ? new Date(`${ymd}T12:00:00Z`) : null);

/** "zaterdag 12 december" / "Saturday 12 December" (+ year when not this year). */
export function formatDate(ymd, locale, now = new Date()) {
  const d = dateObj(ymd);
  if (!d || Number.isNaN(d.getTime())) return '';
  const sameYear = d.getUTCFullYear() === now.getFullYear();
  const s = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'nl-NL', { weekday: 'long', day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }), timeZone: 'UTC' }).format(d);
  return s.charAt(0).toUpperCase() + s.slice(1);
}
export function formatShortDate(ymd, locale) {
  const d = dateObj(ymd);
  if (!d || Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'nl-NL', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(d);
}

/** "14.00 uur – 17.00 uur" (NL) / "14:00 – 17:00" (EN). */
export function formatTimeRange(start, end, locale) {
  if (!start) return '';
  const f = (t) => (locale === 'en' ? t : `${t.replace(':', '.')} uur`);
  return end ? `${f(start)} – ${f(end)}` : f(start);
}

export function mapsRouteUrl(v) {
  if (v.lat != null && v.lng != null) return `https://www.google.com/maps/dir/?api=1&destination=${v.lat},${v.lng}`;
  const q = [v.place_name, v.address].filter(Boolean).join(', ');
  return q ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}` : null;
}

const pad = (n) => String(n).padStart(2, '0');
const compact = (ymd) => ymd.replaceAll('-', '');
function addDays(ymd, n) {
  const d = dateObj(ymd);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function addHours(time, h) {
  const [hh, mm] = time.split(':').map(Number);
  const total = hh * 60 + mm + h * 60;
  return { time: `${pad(Math.floor(total / 60) % 24)}:${pad(total % 60)}`, nextDay: total >= 24 * 60 };
}

/** Start / end for the calendar: all-day without a time; 2 hours when only a start time is known; an end before the start = next day. */
export function eventSpan(v) {
  if (!v.event_date) return null;
  if (!v.start_time) return { allDay: true, start: compact(v.event_date), end: compact(addDays(v.event_date, 1)) };
  let endDate = v.event_date;
  let endTime = v.end_time;
  if (!endTime) {
    const e = addHours(v.start_time, 2);
    endTime = e.time;
    if (e.nextDay) endDate = addDays(v.event_date, 1);
  } else if (endTime <= v.start_time) endDate = addDays(v.event_date, 1);
  return { allDay: false, start: `${compact(v.event_date)}T${v.start_time.replace(':', '')}00`, end: `${compact(endDate)}T${endTime.replace(':', '')}00` };
}

const icsText = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const locationLine = (v) => [v.place_name, v.address, v.location_note].filter(Boolean).join(', ');

/** An .ics file (Europe/Amsterdam local times) for "Add to calendar". */
export function buildIcs(v, { url, uid } = {}) {
  const span = eventSpan(v);
  if (!span) return null;
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const dt = (k, val) => (span.allDay ? `${k};VALUE=DATE:${val}` : `${k};TZID=Europe/Amsterdam:${val}`);
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//LocalGifts//Invite//NL', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid ?? `${Date.now()}`}@localgifts.nl`,
    `DTSTAMP:${stamp}`,
    dt('DTSTART', span.start),
    dt('DTEND', span.end),
    `SUMMARY:${icsText(v.title)}`,
    ...(locationLine(v) ? [`LOCATION:${icsText(locationLine(v))}`] : []),
    `DESCRIPTION:${icsText([v.message, url].filter(Boolean).join('\n\n'))}`,
    ...(url ? [`URL:${url}`] : []),
    'END:VEVENT', 'END:VCALENDAR',
  ];
  return `${lines.join('\r\n')}\r\n`;
}

export function googleCalendarUrl(v, { url } = {}) {
  const span = eventSpan(v);
  if (!span) return null;
  const params = new URLSearchParams({ action: 'TEMPLATE', text: v.title ?? '', dates: `${span.start}/${span.end}`, details: [v.message, url].filter(Boolean).join('\n\n') });
  if (!span.allDay) params.set('ctz', 'Europe/Amsterdam');
  if (locationLine(v)) params.set('location', locationLine(v));
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export const inviteUrl = (token, origin) => `${origin ?? (typeof window !== 'undefined' ? window.location.origin : 'https://localgifts.nl')}/invite/${token}`;
export const whatsappUrl = (text) => `https://wa.me/?text=${encodeURIComponent(text)}`;

/** Responses edit token on the guest's own device, per invitation. */
const respKey = (token) => `lg-invite-response:${token}`;
export function readResponseToken(token) {
  try { return localStorage.getItem(respKey(token)); } catch { return null; }
}
export function storeResponseToken(token, editToken) {
  try { localStorage.setItem(respKey(token), editToken); } catch { /* private mode: the edit link still works */ }
}
