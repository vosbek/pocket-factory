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
  // every name-like field anywhere in the scene: buildings, streets, shops, bus stops, memorials, whatever the kit adds
  const NAMES = new Set(['n', 'name', 'en', 'ref', 'label', 'title', 'brand', 'operator']);
  const walk = v => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') for (const k of Object.keys(v)) { if (NAMES.has(k) && typeof v[k] === 'string') v[k] = ''; else walk(v[k]); }
  };
  const meta = out.meta; delete out.meta;
  walk(out);
  out.meta = meta;
  out.pois = [];
  return out;
}

// Markup characters out of every string headed for a drawing. Names come from OpenStreetMap, which anyone can edit,
// and the kit puts them inside a script block.
export function stripMarkup(v) {
  if (typeof v === 'string') return v.replace(/[<>]/g, '');
  if (Array.isArray(v)) return v.map(stripMarkup);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, stripMarkup(x)]));
  return v;
}

const ABBR = [[/\bstreet\b/i, 'St'], [/\bavenue\b/i, 'Ave'], [/\broad\b/i, 'Rd'], [/\bdrive\b/i, 'Dr'], [/\blane\b/i, 'Ln'],
  [/\bcourt\b/i, 'Ct'], [/\bboulevard\b/i, 'Blvd'], [/\bplace\b/i, 'Pl'], [/\bterrace\b/i, 'Ter'], [/\bcircle\b/i, 'Cir'],
  [/\bstraße\b/i, 'Str'], [/strasse\b/i, 'str']];

// Everything that could point at a home: kept in memory for the final scan, never written down.
export function homeSecrets(text, place) {
  const a = place?.address || {};
  const roads = a.road ? [a.road, ...ABBR.filter(([re]) => re.test(a.road)).map(([re, s]) => a.road.replace(re, s))] : [];
  return [...new Set([text, ...roads, ...roads.map(r => [a.house_number, r].filter(Boolean).join(' ')),
    a.neighbourhood, a.quarter, a.suburb, (+place.lat).toFixed(4), (+place.lon).toFixed(4)].filter(Boolean))];
}

const squash = s => String(s).toLowerCase().replace(/[\s,.\-_/]+/g, ' ').trim();

// Which of the secrets still appear in the finished file? Spacing and case do not hide them.
export function findLeaks(text, secrets) {
  const hay = squash(text);
  return secrets.filter(s => s && squash(s).length >= 4 && hay.includes(squash(s)));
}
