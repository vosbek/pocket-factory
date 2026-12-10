// The fence: what the factory takes in at all. Plain rules, no model.
// What you type is used once, to look the place up on OpenStreetMap. It is never stored and never shown to a model.

const MAX = 120;

// Refusals are written for the person who typed, and say what to do instead.
export function checkInput(raw) {
  if (typeof raw !== 'string') return { ok: false, reason: 'Type a place or an address as plain text.' };
  const text = raw.normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (text.length < 3) return { ok: false, reason: 'Type a place or an address, at least three letters long.' };
  if (text.length > MAX) return { ok: false, reason: `Keep it under ${MAX} characters: a place name or an address is enough.` };
  if (/https?:|www\.|[<>{}`]/i.test(text)) return { ok: false, reason: 'Type a place or an address, not a link or code.' };
  if (text.includes('@')) return { ok: false, reason: 'That looks like an email address. Type a place or an address instead.' };
  if (/^\s*-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?\s*$/.test(text)) return { ok: true, text, coords: true };
  if (!/\p{L}/u.test(text)) return { ok: false, reason: 'Type a place name or an address with at least one word in it.' };
  return { ok: true, text };
}

// Does it look like a home? A house number before a word in what was typed, or a house in what the geocoder
// found: either one is enough to draw the area instead of the address.
const HOUSE_NUMBER = /(^|[\s,])\d{1,6}[a-z]?(\/\d{1,4}[a-z]?)?\s+\p{L}/iu;     // "42 Elm Street", "12/3 Main St"
const STREET_THEN_NUMBER = /\p{L}\.?\s+\d{1,6}[a-z]?\s*(,|$)/iu;                 // "Hauptstraße 12, Berlin", "Main St 12"
const HOME_TYPES = new Set(['house', 'building', 'residential', 'apartments', 'detached', 'semidetached_house', 'terrace',
  'bungalow', 'dormitory', 'farm', 'houseboat', 'static_caravan', 'cabin', 'flat', 'postcode']);

export function looksPersonal(text, place, input = {}) {
  return !!input.coords || HOUSE_NUMBER.test(text) || STREET_THEN_NUMBER.test(text) || !!place?.address?.house_number
    || HOME_TYPES.has(place?.addresstype) || HOME_TYPES.has(place?.type);
}

// Countries that keep left (OpenStreetMap country codes).
const LEFT = new Set(['gb', 'ie', 'jp', 'in', 'hk', 'sg', 'au', 'nz', 'za', 'my', 'th', 'id', 'pk', 'bd', 'lk', 'np', 'ke',
  'ug', 'tz', 'zm', 'zw', 'bw', 'na', 'mz', 'mw', 'cy', 'mt', 'jm', 'tt', 'bb', 'bs', 'mu', 'mo', 'bt', 'bn', 'fj', 'gy', 'sr']);
export const driveSide = cc => (LEFT.has(String(cc || '').toLowerCase()) ? 'left' : 'right');
