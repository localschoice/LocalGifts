// LocalGifts Selected · Haarlem 30: server-side validation of a reply, taken unchanged from the client package (server/validate.mjs).
// Treat the request as JSON data. Resolve the record server-side before calling validate.
// Persist plain text. Escape every value for its output context when rendering or emailing.
const weekdays = ['Ma', 'Di', 'Wo', 'Do', 'Vr', 'Za', 'Zo']
const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/
const invalid = 'Controleer de ingevulde gegevens en probeer het opnieuw.'

function check(ok, message = invalid) {
  if (!ok) throw new Error(message)
}

function fields(obj, keys) {
  check(obj && typeof obj === 'object' && !Array.isArray(obj))
  check(Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj, k)))
}

function text(value, max, label, multiline = false) {
  check(typeof value === 'string' && value.isWellFormed())
  check(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value))
  const clean = value.trim().replace(/\r\n?/g, '\n')
    .replace(multiline ? /[^\S\n]+/gu : /\s+/gu, ' ')
  check(clean.length <= max, `Gebruik maximaal ${max} tekens voor ${label}.`)
  return clean
}

function validEmail(address) {
  const parts = address.split('@')
  if (parts.length !== 2 || parts[0].length > 64) return false
  const [user, domain] = parts
  if (!/^[^\s@<>(),;:"\\[\]]+$/u.test(user) || user.startsWith('.') ||
      user.endsWith('.') || user.includes('..')) return false
  const labels = domain.split('.')
  return labels.length >= 2 && labels.every(part =>
    /^[\p{L}\p{N}-]{1,63}$/u.test(part) && !part.startsWith('-') && !part.endsWith('-'))
}

function availability(rows) {
  check(Array.isArray(rows) && rows.length <= 30, 'Kies maximaal 30 tijdvakken per cadeau.')
  const seen = new Set()
  const result = []
  for (const row of rows) {
    fields(row, ['days', 'from', 'to'])
    check(Array.isArray(row.days) && row.days.length <= 7 &&
      row.days.every(day => weekdays.includes(day)), 'Kies geldige dagen voor het tijdvak.')
    const days = weekdays.filter(day => row.days.includes(day))
    const {from, to} = row
    if (from !== '' || to !== '') {
      check(typeof from === 'string' && clock.test(from), 'Kies een geldige begintijd.')
      check(typeof to === 'string' && clock.test(to), 'Kies een geldige eindtijd.')
      check(from < to, 'Kies een eindtijd na de begintijd op dezelfde dag.')
    } else if (!days.length) continue

    // Keep each choice of weekdays paired with its own local Amsterdam hours.
    const key = [days.join(','), from, to].join('|')
    if (!seen.has(key)) result.push({ days, from, to })
    seen.add(key)
  }
  return result
}

function arrangement(gift) {
  fields(gift, ['name', 'text', 'note', 'priceCents', 'slots'])
  const name = text(gift.name, 65, 'de cadeaunaam')
  const description = text(gift.text, 210, 'de omschrijving', true)
  check(name, 'Vul de naam van het cadeau in.')
  check(description, 'Omschrijf kort wat de ontvanger krijgt.')
  const note = text(gift.note, 120, 'de aanvullende wensen')
  const {priceCents} = gift
  check(priceCents === null || (Number.isInteger(priceCents) &&
    priceCents > 0 && priceCents <= 999999999),
    'Vul een positieve cadeauprijs in van maximaal € 9.999.999,99 of laat de prijs open.')
  return { name, text: description, note, priceCents, slots: availability(gift.slots) }
}

export function validate(input, record) {
  fields(input, ['kind', 'name', 'email', 'phone', 'callback', 'time', 'comment', 'later', 'ideas'])
  const {kind, callback, later} = input
  check(kind === 'response' || kind === 'callback')
  check(typeof callback === 'boolean' && typeof later === 'boolean' && Array.isArray(input.ideas))
  check(record && Array.isArray(record.proposals), 'Deze uitnodiging is niet meer beschikbaar.')

  const name = text(input.name, 60, 'de voornaam')
  const email = text(input.email, 254, 'het e-mailadres')
  const phone = text(input.phone, 27, 'het telefoonnummer')
  const time = text(input.time, 90, 'het belmoment')
  const comment = text(input.comment, 300, 'de wensen', true)
  if (callback) {
    check(/^\+?[\d ().-]+$/.test(phone) && /^\d{8,15}$/.test(phone.replace(/\D/g, '')),
      'Vul een geldig telefoonnummer in om teruggebeld te worden.')
  } else {
    check(!phone, 'Vink het terugbelverzoek aan of verwijder het telefoonnummer.')
  }

  if (kind === 'callback') {
    check(callback && !later && !comment && !email && input.ideas.length === 0,
      'Vul voor een terugbelverzoek alleen je naam, telefoonnummer en belmoment in.')
  } else {
    check(!time, 'Zet je gewenste belmoment bij de wensen.')
    check((callback && !email) || validEmail(email), 'Vul een geldig e-mailadres in.')
    check(input.ideas.length >= 1 && input.ideas.length <= 2, 'Kies één of twee ideeën om te bespreken.')
  }

  const allowed = new Set(record.proposals.map(p => p.key))
  const ideas = input.ideas.map(idea => {
    fields(idea, ['key', 'discuss', 'gift'])
    const {key, discuss} = idea
    check(typeof key === 'string' && allowed.delete(key),
      'Kies elk idee uit deze uitnodiging maximaal één keer.')
    check(typeof discuss === 'boolean')
    if (discuss) check(idea.gift === null, 'Laat het cadeau open als je het samen wilt bedenken.')
    return { key, discuss, gift: discuss ? null : arrangement(idea.gift) }
  })
  return { kind, name, email, phone, callback, time, comment, later, ideas }
}
