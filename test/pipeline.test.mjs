import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import path from 'node:path';
import { runPipeline, STEPS } from '../factory/pipeline.mjs';
import { openStore } from '../factory/store.mjs';
import { openLedger } from '../factory/ledger.mjs';
import { makeJudgment, OFF_LOOK } from '../factory/judgment.mjs';
import { metresBetween, AREA_SIZE } from '../factory/privacy.mjs';
import { testConfig, fixtureGeocode, fakeGeocode, FIX } from './helpers.mjs';

function setup(osmFixture, geocode, judgment) {
  const cfg = testConfig();
  const store = openStore(cfg.dataDir);
  const ledger = openLedger(path.join(cfg.dataDir, 'ledger.json'), cfg);
  const deps = { cfg, store, ledger, geocode, judgment: judgment || makeJudgment(cfg, ledger),
    fetchOsm: async (lat, lon, size, out) => fs.copyFileSync(path.join(FIX, osmFixture, 'osm.json'), out) };
  return { cfg, store, deps };
}

// A park stands in for a home: the test needs a home's shape, not a real person's house.
const HOME = { lat: '39.9762200', lon: '-83.0070576', addresstype: 'house', name: '',
  address: { house_number: '42', road: 'Example Street', quarter: 'Victorian Village', city: 'Columbus', state: 'Ohio', country_code: 'us' } };

test('a public place goes through every step and comes out as a drawing, free with the model off', { timeout: 180_000 }, async () => {
  const { store, deps } = setup('goodale', fixtureGeocode('goodale/geocode.json'));
  const id = store.create().id;
  await runPipeline({ id, text: 'Goodale Park, Columbus' }, deps);
  const r = store.get(id);
  assert.equal(r.status, 'done', JSON.stringify(r.steps.filter(s => s.status !== 'done')));
  assert.deepEqual(r.steps.map(s => s.name), STEPS);
  assert.ok(r.steps.every(s => s.status === 'done'));
  assert.equal(r.label, 'Goodale Park, Columbus');
  assert.equal(r.area, false);
  assert.equal(r.usd, 0);
  assert.ok(r.issues.some(i => /model is switched off/.test(i.text)));
  const html = fs.readFileSync(store.drawingPath(id), 'utf8');
  assert.match(html, /Goodale Park, Columbus/);
  assert.ok(fs.existsSync(store.picturePath(id)), 'the check picture is kept for the board');
  assert.ok(r.share && r.share.length >= 24, 'a hard-to-guess share token');
  assert.equal(fs.existsSync(path.join(deps.cfg.dataDir, 'work', id)), false, 'the work folder is gone');
});

test('a home address becomes the neighbourhood: the house is outside the square and nothing names it', { timeout: 180_000 }, async () => {
  const { store, deps } = setup('area', fakeGeocode(HOME));
  const id = store.create().id;
  await runPipeline({ id, text: '42 Example Street, Columbus' }, deps);
  const r = store.get(id);
  assert.equal(r.status, 'done', JSON.stringify(r.steps.filter(s => s.status !== 'done')));
  assert.equal(r.label, 'Near Columbus, Ohio');
  assert.equal(r.area, true);
  assert.ok(r.issues.some(i => i.status === 'fixed' && /neighbourhood/.test(i.text)));
  const html = fs.readFileSync(store.drawingPath(id), 'utf8');
  for (const secret of ['Example Street', '42 Example', '39.97622', '-83.00705', 'Victorian Village']) {
    assert.ok(!html.includes(secret), `the drawing carries "${secret}"`);
  }
  const everything = fs.readdirSync(path.join(deps.cfg.dataDir, 'runs')).map(f => fs.readFileSync(path.join(deps.cfg.dataDir, 'runs', f), 'utf8')).join('');
  assert.doesNotMatch(everything, /Example/, 'what was typed is not stored');
  const c = r.center;
  assert.ok(metresBetween({ lat: +HOME.lat, lon: +HOME.lon }, c) > AREA_SIZE / Math.SQRT2 + 15);
});

test('the fence refuses before anything is looked up', async () => {
  let looked = false;
  const { store, deps } = setup('goodale', async () => { looked = true; return null; });
  const id = store.create().id;
  await runPipeline({ id, text: 'https://example.com' }, deps);
  const r = store.get(id);
  assert.equal(r.status, 'refused');
  assert.match(r.reason, /not a link/);
  assert.equal(r.label, 'A request the fence refused');
  assert.equal(looked, false);
});

test('a place the map does not know is refused with a plain reason', async () => {
  const { store, deps } = setup('goodale', async () => null);
  const id = store.create().id;
  await runPipeline({ id, text: 'Qwzx Plonk' }, deps);
  const r = store.get(id);
  assert.equal(r.status, 'refused');
  assert.match(r.reason, /could not find/i);
  assert.equal(r.label, 'A place the map does not know');
});

test('the final check withholds a drawing that still carries the address, and keeps nothing', { timeout: 180_000 }, async () => {
  const leaky = { research: async ctx => ({ usd: 0, issues: [], look: { ...OFF_LOOK(ctx), notes: [{ title: 'Oops', text: 'Right by 42 Example Street.', url: 'https://www.openstreetmap.org/copyright' }] } }),
    checkPicture: async () => ({ usd: 0, fixes: [], issues: [] }) };
  const { store, deps } = setup('area', fakeGeocode(HOME), leaky);
  const id = store.create().id;
  await runPipeline({ id, text: '42 Example Street, Columbus' }, deps);
  const r = store.get(id);
  assert.equal(r.status, 'withheld');
  assert.equal(r.steps.find(s => s.name === 'Final check').status, 'failed');
  assert.equal(fs.existsSync(store.drawingPath(id)), false);
  assert.equal(r.share, undefined);
  assert.doesNotMatch(JSON.stringify(r), /Example/);
});

test('a busy map service is tried once more, and then named plainly if it is still busy', { timeout: 180_000 }, async () => {
  let tries = 0;
  const { store, deps } = setup('goodale', fixtureGeocode('goodale/geocode.json'));
  deps.retryMs = 0;
  deps.fetchOsm = async (lat, lon, size, out) => { if (++tries === 1) throw new Error('fetch_osm.py failed: JSONDecodeError'); fs.copyFileSync(path.join(FIX, 'goodale', 'osm.json'), out); };
  const a = store.create().id;
  await runPipeline({ id: a, text: 'Goodale Park, Columbus' }, deps);
  assert.equal(store.get(a).status, 'done');
  assert.equal(tries, 2);
  deps.fetchOsm = async () => { throw new Error('fetch_osm.py failed: JSONDecodeError'); };
  const b = store.create().id;
  await runPipeline({ id: b, text: 'Goodale Park, Columbus' }, deps);
  assert.equal(store.get(b).status, 'failed');
  assert.match(store.get(b).reason, /map service.*busy/);
});

import { plotIssues } from '../factory/pipeline.mjs';

test('a place name carrying markup cannot put a tag into the drawing', { timeout: 180_000 }, async () => {
  const evil = JSON.parse(fs.readFileSync(path.join(FIX, 'goodale', 'geocode.json'), 'utf8'))[0];
  evil.name = 'Park</SCRIPT><img src=x onerror=document.title=1337>';
  const { store, deps } = setup('goodale', fakeGeocode(evil));
  const id = store.create().id;
  await runPipeline({ id, text: 'Goodale Park, Columbus' }, deps);
  assert.equal(store.get(id).status, 'done');
  const html = fs.readFileSync(store.drawingPath(id), 'utf8');
  assert.ok(!html.includes('<img src=x') && !html.includes('Park</SCRIPT'), 'the injected tag is not in the drawing');
  assert.doesNotMatch(JSON.stringify(store.get(id)), /[<>]/);
});

test('near a home, a landmark cut by the edge is mentioned without its name', () => {
  const plot = { famous_cut: ['St Mary Church'], famous_inside: [], moved_m: 0 };
  assert.doesNotMatch(JSON.stringify(plotIssues(plot, true)), /Mary/);
  assert.match(JSON.stringify(plotIssues(plot, false)), /St Mary Church/);
});

test('a withheld run leaves no picture behind either', { timeout: 180_000 }, async () => {
  const leaky = { research: async ctx => ({ usd: 0, issues: [], look: { ...OFF_LOOK(ctx), notes: [{ title: 'Oops', text: 'By 42 Example Street.', url: 'https://www.openstreetmap.org/copyright' }] } }),
    checkPicture: async () => ({ usd: 0, fixes: [], issues: [] }) };
  const { store, deps } = setup('area', fakeGeocode(HOME), leaky);
  const id = store.create().id;
  await runPipeline({ id, text: '42 Example Street, Columbus' }, deps);
  assert.equal(fs.existsSync(store.picturePath(id)), false);
});
