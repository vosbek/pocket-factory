// Looks a place up on OpenStreetMap's Nominatim. This is the one moment what was typed leaves the factory.
// Nominatim's policy: an identifying user agent and no more than one request a second.
export function makeGeocoder(cfg, fetchFn = fetch, { gapMs = 1100 } = {}) {
  let last = 0;
  async function geocode(text, input = {}) {
    const hit = await once(text, input);
    // a full address the search does not know: try the street and town (the drawing shows the area anyway)
    const street = text.replace(/^\s*\d{1,6}[a-z]?\s+/i, '');
    if (!hit && !input.coords && street !== text) return once(street, input);
    return hit;
  }
  return geocode;

  async function once(text, input) {
    const wait = last + gapMs - Date.now();
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    last = Date.now();
    const u = new URL(input.coords ? '/reverse' : '/search', cfg.nominatim);
    u.searchParams.set('format', 'jsonv2'); u.searchParams.set('addressdetails', '1');
    if (input.coords) {
      const [lat, lon] = text.split(',').map(s => s.trim());
      u.searchParams.set('lat', lat); u.searchParams.set('lon', lon); u.searchParams.set('zoom', '18');
    } else { u.searchParams.set('q', text); u.searchParams.set('limit', '1'); }
    try {
      const res = await fetchFn(u, { headers: { 'User-Agent': cfg.userAgent, 'Accept-Language': 'en' }, signal: AbortSignal.timeout(20_000) });
      if (!res.ok) return null;
      const body = await res.json();
      const hit = Array.isArray(body) ? body[0] : body;
      return hit && hit.lat !== undefined && !hit.error ? hit : null;
    } catch { return null; }
  }
}
