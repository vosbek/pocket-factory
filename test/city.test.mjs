import { test } from 'node:test';
import assert from 'node:assert/strict';
import { composeCity, applyFixes } from '../factory/city.mjs';
import { OFF_LOOK } from '../factory/judgment.mjs';

const ctx = { label: 'Short North, Columbus', region: 'Columbus, Ohio', area: false };

test('a city.json has what the kit requires: name, styles, and sourced seasons covering every month', () => {
  const c = composeCity(OFF_LOOK(ctx), ctx);
  assert.equal(c.name, 'Short North, Columbus');
  assert.equal(c.region, 'Columbus, Ohio');
  assert.equal(c.styles.default.facade, 'brick');
  assert.equal(c.months.length, 12);
  for (const s of c.seasons) assert.ok(s.note.text && s.note.source && s.note.url);
});

test('small sheds stay one storey whatever the look says', () => {
  const c = composeCity({ ...OFF_LOOK(ctx), levels: 6 }, ctx);
  assert.equal(c.styles.default.levels, 6);
  assert.deepEqual(c.styles.rules.find(r => r.if.maxArea).set.levels, 1);
});

test('field notes name the sources, and an area drawing says plainly what it leaves out', () => {
  const area = composeCity(OFF_LOOK({ area: true }), { label: 'Near Springfield, Ohio', region: 'Ohio', area: true });
  const text = JSON.stringify(area.notes);
  assert.match(text, /not the house/i);
  assert.match(text, /openstreetmap\.org/);
});

test('fixes from the picture check change only their knob', () => {
  const look = OFF_LOOK(ctx);
  const out = applyFixes(look, [{ knob: 'wall', value: '#a8573f' }, { knob: 'levels', value: '7' }, { knob: 'roof', value: 'hipped' }]);
  assert.deepEqual(out.wall, ['#a8573f']); assert.equal(out.levels, 7); assert.equal(out.roof, 'hipped');
  assert.equal(out.facade, look.facade);
  assert.notEqual(look.levels, 7, 'the original look is untouched');
});
