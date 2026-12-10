// One run, from what was typed to a published drawing. Every step is plain code except "Research the place" and
// "Check the picture", which ask the model when it is switched on (factory/judgment.mjs).
// The order is checked by the TLA+ model in verification/Factory.tla: nothing is published before the final check.
import fs from 'node:fs';
import path from 'node:path';
import { checkInput, looksPersonal, driveSide } from './fence.mjs';
import { areaCenter, AREA_SIZE, metresBetween, scrubScene, areaLabel, publicLabel, findLeaks, homeSecrets, stripMarkup } from './privacy.mjs';
import { composeCity, applyFixes } from './city.mjs';
import { makeKit } from './kit.mjs';

export const STEPS = ['Check what was typed', 'Find the place', 'Fetch the map', 'Place the square', 'Build the scene',
  'Leave out names', 'Research the place', 'Draw it', 'Check the picture', 'Final check', 'Publish'];

const PUBLIC_SIZE = 200;
const MAX_HTML = 6 << 20;

// The square's own report, in words. Near a home no landmark is named: a name narrows down where the home is.
export function plotIssues(plot, area) {
  const list = [];
  if (!area && plot.moved_m > 1 && plot.famous_inside?.length)
    list.push({ status: 'fixed', text: `The square moved ${Math.round(plot.moved_m)} m so that ${plot.famous_inside.slice(0, 2).join(' and ')} sit wholly inside.` });
  for (const name of plot.famous_cut || [])
    list.push({ status: 'not-done', text: area ? 'The edge of the square cuts a landmark. It is drawn as it falls (best effort).' : `The edge of the square cuts ${name}. It is drawn as it falls (best effort).` });
  return stripMarkup(list);
}

class Stop extends Error { constructor(status, reason) { super(reason); this.status = status; } }

export async function runPipeline({ id, text }, deps) {
  const { cfg, store, judgment } = deps;
  const kit = { ...makeKit(cfg), ...(deps.fetchOsm ? { fetchOsm: deps.fetchOsm } : {}) };
  const work = path.join(cfg.dataDir, 'work', id);
  fs.mkdirSync(work, { recursive: true });
  const f = name => path.join(work, name);
  store.update(id, { status: 'running', started: new Date().toISOString(), steps: STEPS.map(name => ({ name, status: 'waiting' })) });
  const issues = [];
  const addIssues = list => { issues.push(...list); store.update(id, { issues }); };
  let usd = 0;

  async function step(name, fn) {
    const t0 = Date.now();
    const set = patch => store.update(id, r => ({ steps: r.steps.map(s => (s.name === name ? { ...s, ...patch } : s)) }));
    set({ status: 'running' });
    try { const out = await fn(); set({ status: 'done', ms: Date.now() - t0 }); return out; }
    catch (e) { set({ status: 'failed', ms: Date.now() - t0 }); throw e; }
  }

  // Everything that could point at a home. Kept in memory for the final check, never written down.
  let secrets = [];
  try {
    const input = await step('Check what was typed', () => {
      const c = checkInput(text);
      if (!c.ok) { store.update(id, { label: 'A request the fence refused' }); throw new Stop('refused', c.reason); }
      return c;
    });

    const where = await step('Find the place', async () => {
      const place = await deps.geocode(input.text, input);
      if (!place || !Number.isFinite(+place.lat)) { store.update(id, { label: 'A place the map does not know' }); throw new Stop('refused', 'We could not find that place on OpenStreetMap. Try a town, a neighbourhood, a landmark or a full address.'); }
      const area = looksPersonal(input.text, place, input);
      const a = place.address || {};
      if (area) secrets = homeSecrets(input.text, place);
      const center = area ? areaCenter(+place.lat, +place.lon) : { lat: +place.lat, lon: +place.lon };
      const label = stripMarkup(area ? areaLabel(place) : publicLabel(place));
      const region = stripMarkup([a.city || a.town || a.village || a.county, a.state || a.country].filter(Boolean).join(', '));
      store.update(id, { label, area, center });
      if (area) addIssues([{ status: 'fixed', text: 'This looks like a home address, so the drawing shows the neighbourhood near it, not the house. No street names or house numbers are drawn.' }]);
      return { area, center, label, region, cc: a.country_code, home: area ? { lat: +place.lat, lon: +place.lon } : null };
    });
    text = null;   // what was typed is not needed again

    const size = where.area ? AREA_SIZE : PUBLIC_SIZE;
    await step('Fetch the map', async () => {
      // the public map servers are often busy: one more try after a pause, then say so plainly
      const once = () => kit.fetchOsm(where.center.lat, where.center.lon, size, f('osm.json'));
      try { await once(); }
      catch {
        await new Promise(r => setTimeout(r, deps.retryMs ?? 20_000));
        try { await once(); }
        catch { throw new Stop('failed', 'The OpenStreetMap map service is busy right now. Ask for this drawing again in a few minutes.'); }
      }
    });

    await step('Place the square', async () => {
      // a home's square never slides: sliding could bring the house back in
      await kit.plot(f('osm.json'), f('plot.json'), { size, slide: where.area ? 0 : 0.4 });
      const plot = JSON.parse(fs.readFileSync(f('plot.json'), 'utf8'));
      if (where.area && metresBetween(where.home, plot) <= AREA_SIZE / Math.SQRT2 + 15)
        throw new Stop('withheld', 'The square came too close to the address, so the drawing was stopped.');
      addIssues(plotIssues(plot, where.area));
    });

    const scene = await step('Build the scene', async () => {
      await kit.prep(f('osm.json'), f('plot.json'), driveSide(where.cc), f('scene.json'));
      const s = JSON.parse(fs.readFileSync(f('scene.json'), 'utf8'));
      if ((s.buildings || []).length + (s.roads || []).length < 3)
        throw new Stop('refused', 'There is almost nothing mapped here on OpenStreetMap, so there is nothing to draw. Try somewhere nearby with streets and buildings.');
      const noHeight = s.buildings.filter(b => b.h === undefined && b.lv === undefined).length;
      if (noHeight) addIssues([{ status: 'not-done', text: `${noHeight} of ${s.buildings.length} buildings have no height on the map, so they are drawn at a typical height for the area.` }]);
      return s;
    });

    await step('Leave out names', () => fs.writeFileSync(f('scene.json'), JSON.stringify(stripMarkup(scrubScene(scene, { label: where.label, area: where.area })))));
    fs.rmSync(f('osm.json'), { force: true });   // the raw map around a home is not kept a moment longer than needed

    const ctx = { run: id, label: where.label, region: where.region, cc: where.cc, lat: where.center.lat, area: where.area };
    let look = await step('Research the place', async () => {
      const r = await judgment.research(ctx);
      usd += r.usd; store.update(id, { usd }); addIssues(r.issues || []);
      return r.look;
    });

    const draw = async l => {
      fs.writeFileSync(f('city.json'), JSON.stringify(stripMarkup(composeCity(l, ctx)), null, 1));
      await kit.build(f('scene.json'), f('city.json'), f('drawing.html'));
    };
    await step('Draw it', () => draw(look));

    let picture;
    await step('Check the picture', async () => {
      const shot = async () => {
        let errors = '';
        try { await kit.render(f('drawing.html'), f('shots')); }
        catch (e) { if (!/Page errors/.test(e.stdout || '')) throw e; errors = e.stdout.split('Page errors:')[1].trim(); }
        return { png: fs.readFileSync(f('shots/drawing-iso.png')), errors };
      };
      let { png, errors } = await shot();
      if (errors) addIssues([{ status: 'not-done', text: 'The drawing reported a page error while it was checked. It may show a gap.' }]);
      const c = await judgment.checkPicture(ctx, png);
      usd += c.usd; store.update(id, { usd }); addIssues(c.issues || []);
      if (c.fixes?.length) { look = applyFixes(look, c.fixes); await draw(look); ({ png } = await shot()); }
      picture = png;   // kept until the final check passes
    });

    // FinalCheck (Factory.tla): nothing reaches Publish without passing this
    const html = await step('Final check', () => {
      const h = fs.readFileSync(f('drawing.html'), 'utf8');
      if (h.length > MAX_HTML) throw new Stop('withheld', 'The drawing came out too large to share, so it was not published.');
      if (findLeaks(h, secrets).length) throw new Stop('withheld', 'The finished drawing still carried part of the address, so it was not published. Nothing from it was kept.');
      return h;
    });

    // Publish (Factory.tla)
    await step('Publish', () => { fs.writeFileSync(store.picturePath(id), picture); store.publish(id, html); });
    store.update(id, { status: 'done', finished: new Date().toISOString() });
  } catch (e) {
    const status = e instanceof Stop ? e.status : 'failed';
    const reason = e instanceof Stop ? e.message : 'Something broke while drawing this. It has been logged; try again later.';
    if (!(e instanceof Stop)) console.error(`run ${id}:`, e.message);
    if (status === 'withheld') fs.rmSync(store.picturePath(id), { force: true });
    store.update(id, r => ({ status, reason, finished: new Date().toISOString(),
      steps: r.steps.map(s => (s.status === 'waiting' ? { ...s, status: 'skipped' } : s)) }));
  } finally {
    secrets = []; text = null;
    fs.rmSync(work, { recursive: true, force: true });
  }
}
