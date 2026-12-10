import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaCenter, metresBetween, AREA_SIZE, scrubScene, areaLabel, publicLabel, findLeaks } from '../factory/privacy.mjs';

// a seeded random walk over the globe, so the test is the same every run
function* houses(n) { let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) yield { lat: -60 + r() * 120, lon: -180 + r() * 360 }; }

test('a home is never inside its own drawing: the centre sits beyond the square\'s corner', () => {
  const corner = AREA_SIZE / Math.SQRT2, footprint = 15;
  for (const h of houses(5000)) {
    const c = areaCenter(h.lat, h.lon);
    const d = metresBetween(h, c);
    assert.ok(d > corner + footprint, `house ${h.lat},${h.lon} only ${d.toFixed(1)} m from the centre`);
    assert.ok(d < 700, 'but still the same neighbourhood');
  }
});

test('two homes on the same block get the same square, so the square does not point at either', () => {
  const a = areaCenter(40.00010, -83.00010), b = areaCenter(40.00030, -83.00040);
  assert.deepEqual(a, b);
});

test('the area label names the town, never the street or number', () => {
  const place = { address: { house_number: '42', road: 'Elm Street', suburb: 'Westgate', city: 'Springfield', state: 'Ohio', country: 'United States' } };
  assert.equal(areaLabel(place), 'Near Springfield, Ohio');
  assert.equal(areaLabel({ address: { village: 'Little Haven', county: 'Pembrokeshire', country: 'United Kingdom' } }), 'Near Little Haven, Pembrokeshire');
});

test('a public place keeps its own name and town', () => {
  assert.equal(publicLabel({ name: 'Short North', address: { city: 'Columbus', state: 'Ohio' } }), 'Short North, Columbus');
  assert.equal(publicLabel({ name: 'Columbus', address: { city: 'Columbus', state: 'Ohio' } }), 'Columbus, Ohio');
});

test('in area mode every name leaves the scene and the place line becomes the label', () => {
  const scene = { meta: { place: '42, Elm Street, Westgate, Springfield' },
    buildings: [{ id: 'w1', n: 'The Smiths' }], routes: [{ kind: 'ped', name: 'Elm Street', p: [] }],
    centerlines: [{ name: 'Elm Street', p: [] }], pois: [{ name: 'Corner Shop' }] };
  const out = scrubScene(scene, { label: 'Near Springfield, Ohio', area: true });
  assert.equal(out.meta.place, 'Near Springfield, Ohio');
  assert.equal(out.buildings[0].n, ''); assert.equal(out.routes[0].name, ''); assert.equal(out.centerlines[0].name, '');
  assert.deepEqual(out.pois, []);
  assert.doesNotMatch(JSON.stringify(out), /Elm|Smith|Westgate|42/);
});

test('a public place keeps its street and shop names but still gets the clean label', () => {
  const scene = { meta: { place: 'full geocoder line' }, buildings: [{ n: 'Library' }], routes: [{ name: 'High Street' }], centerlines: [], pois: [{ name: 'Cafe' }] };
  const out = scrubScene(scene, { label: 'Short North, Columbus', area: false });
  assert.equal(out.meta.place, 'Short North, Columbus');
  assert.equal(out.routes[0].name, 'High Street'); assert.equal(out.pois.length, 1);
});

test('the final scan finds a secret in any case and spacing, and ignores tiny ones', () => {
  const html = '<p>drawn near 42  elm street</p>';
  assert.deepEqual(findLeaks(html, ['42 Elm Street', 'Ohio', 'ab']), ['42 Elm Street']);
  assert.deepEqual(findLeaks('<p>nothing here</p>', ['42 Elm Street']), []);
});

import { homeSecrets, stripMarkup } from '../factory/privacy.mjs';

test('in area mode every name and ref anywhere in the scene goes, bus stops and memorials included', () => {
  const scene = { meta: {}, buildings: [], routes: [], centerlines: [], pois: [],
    furniture: [{ k: 'bus_stop', name: 'Example St & Oak Ave', ref: '1234' }, { k: 'memorial', name: 'Smith Memorial' }] };
  const out = scrubScene(scene, { label: 'Near Springfield, Ohio', area: true });
  assert.doesNotMatch(JSON.stringify(out), /Example|Oak|1234|Smith/);
});

test('the secrets of a home include the usual abbreviations of its street', () => {
  const s = homeSecrets('42 Example Street, Springfield', { lat: '40.1', lon: '-83.2', address: { house_number: '42', road: 'Example Street', suburb: 'Westgate' } });
  for (const want of ['Example Street', 'Example St', '42 Example St', 'Westgate', '40.1000']) assert.ok(s.includes(want), want);
  assert.deepEqual(findLeaks('<p>Example St and Oak</p>', s), ['Example St']);
});

test('markup characters are taken out of every string that goes into a drawing', () => {
  const evil = { meta: { place: 'Park</SCRIPT><img src=x onerror=alert(1)>' }, list: [{ n: 'a<b>' }], k: 3 };
  const out = stripMarkup(evil);
  assert.doesNotMatch(JSON.stringify(out), /[<>]/);
  assert.equal(out.k, 3);
});
