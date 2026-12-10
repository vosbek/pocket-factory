// Homes: we draw the area, never the house. Done the way the author's own home drawing was done:
// the square is moved off the house, nothing marks it, the page names only the town, and no street names go in.
// Then a scan of the finished file, because hiding something on screen is not the same as leaving it out.

const M_PER_DEG = 111320;
const CELL = 400;               // metres: every home in one 400 m cell gets the same square
export const AREA_SIZE = 240;   // metres: the side of an area drawing; its corner is 170 m from its centre

export function metresBetween(a, b) {
  const lat = ((a.lat + b.lat) / 2) * Math.PI / 180;
  const dx = (b.lon - a.lon) * M_PER_DEG * Math.cos(lat), dy = (b.lat - a.lat) * M_PER_DEG;
  return Math.hypot(dx, dy);
}

// The centre of the cell just north of the home's cell. A home anywhere in its cell is then 200 to 630 m from the
// centre: always beyond the square's corner (170 m), always in the same neighbourhood.
export function areaCenter(lat, lon) {
  const j = Math.floor((lat * M_PER_DEG) / CELL);
  const band = (((j + 0.5) * CELL) / M_PER_DEG) * Math.PI / 180;
  const perLon = M_PER_DEG * Math.cos(band);
  const i = Math.floor((lon * perLon) / CELL);
  const r6 = v => Math.round(v * 1e6) / 1e6;
  return { lat: r6(((j + 1.5) * CELL) / M_PER_DEG), lon: r6(((i + 0.5) * CELL) / perLon) };
}

const town = a => a.city || a.town || a.village || a.hamlet || a.municipality || a.suburb || a.county || '';
const region = a => a.state || a.county || a.region || a.country || '';

export function areaLabel(place) {
  const a = place?.address || {};
  const t = town(a), r = region(a);
  if (!t) return r ? `Somewhere in ${r}` : 'A neighbourhood';
  return r && r !== t ? `Near ${t}, ${r}` : `Near ${t}`;
}

export function publicLabel(place) {
  const a = place?.address || {};
  const name = place?.name || town(a) || '', t = town(a);
  const second = t && t !== name ? t : region(a);
  return [name, second].filter(Boolean).join(', ') || 'A place';
}

// Area mode: every name leaves the scene (buildings, streets, shops). Every mode: the place line is our label,
// never the geocoder's full line, which can carry a house number.
export function scrubScene(scene, { label, area }) {
  const out = structuredClone(scene);
  out.meta = { ...out.meta, place: label };
  if (!area) return out;
  for (const b of out.buildings || []) b.n = '';
  for (const r of out.routes || []) r.name = '';
  for (const c of out.centerlines || []) c.name = '';
  out.pois = [];
  return out;
}

const squash = s => String(s).toLowerCase().replace(/[\s,.\-_/]+/g, ' ').trim();

// Which of the secrets still appear in the finished file? Spacing and case do not hide them.
export function findLeaks(text, secrets) {
  const hay = squash(text);
  return secrets.filter(s => s && squash(s).length >= 4 && hay.includes(squash(s)));
}
