import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGeocoder } from '../factory/geocode.mjs';

const cfg = { nominatim: 'https://nominatim.example', userAgent: 'pocket-factory/test' };
function fakeFetch(body) { const calls = []; const f = async (url, opts) => { calls.push({ url: String(url), opts }); return { ok: true, json: async () => body }; }; f.calls = calls; return f; }

test('a search asks Nominatim once, with address details and our user agent, and keeps the first hit', async () => {
  const f = fakeFetch([{ lat: '1', lon: '2', name: 'A' }, { lat: '3', lon: '4' }]);
  const g = makeGeocoder(cfg, f, { gapMs: 0 });
  const p = await g('Goodale Park, Columbus', { text: 'Goodale Park, Columbus' });
  assert.equal(p.name, 'A');
  const u = new URL(f.calls[0].url);
  assert.equal(u.pathname, '/search'); assert.equal(u.searchParams.get('q'), 'Goodale Park, Columbus');
  assert.equal(u.searchParams.get('addressdetails'), '1'); assert.equal(u.searchParams.get('limit'), '1');
  assert.equal(f.calls[0].opts.headers['User-Agent'], 'pocket-factory/test');
});

test('coordinates are looked up in reverse', async () => {
  const f = fakeFetch({ lat: '39.9', lon: '-83', address: {} });
  const g = makeGeocoder(cfg, f, { gapMs: 0 });
  await g('39.9, -83', { text: '39.9, -83', coords: true });
  const u = new URL(f.calls[0].url);
  assert.equal(u.pathname, '/reverse'); assert.equal(u.searchParams.get('lat'), '39.9'); assert.equal(u.searchParams.get('lon'), '-83');
});

test('nothing found, or the service down, means null rather than a guess', async () => {
  assert.equal(await makeGeocoder(cfg, fakeFetch([]), { gapMs: 0 })('Nowhere', { text: 'Nowhere' }), null);
  const down = async () => ({ ok: false, status: 503, json: async () => ({}) });
  assert.equal(await makeGeocoder(cfg, down, { gapMs: 0 })('Somewhere', { text: 'Somewhere' }), null);
});

test('calls are spaced at least a second apart, as the Nominatim policy asks', async () => {
  const f = fakeFetch([{ lat: '1', lon: '2' }]);
  const g = makeGeocoder(cfg, f, { gapMs: 1000 });
  const t0 = Date.now(); await g('a place', { text: 'a place' }); await g('b place', { text: 'b place' });
  assert.ok(Date.now() - t0 >= 990);
});

test('an address the search cannot find is tried again as its street and town, without the house number', async () => {
  const calls = [];
  const f = async url => { calls.push(new URL(url).searchParams.get('q')); return { ok: true, json: async () => (calls.length === 1 ? [] : [{ lat: '1', lon: '2' }]) }; };
  const p = await makeGeocoder(cfg, f, { gapMs: 0 })('1 Capitol Square, Columbus, OH', { text: '1 Capitol Square, Columbus, OH' });
  assert.deepEqual(calls, ['1 Capitol Square, Columbus, OH', 'Capitol Square, Columbus, OH']);
  assert.equal(p.lat, '1');
});
