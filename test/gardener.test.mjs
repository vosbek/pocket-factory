import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recurring, draftReport } from '../factory/gardener.mjs';

const run = (...texts) => ({ status: 'done', issues: texts.map(t => ({ status: 'not-done', text: t })) });

test('issues that differ only in their numbers count as the same issue', () => {
  const r = recurring([run('3 of 9 buildings have no height on the map.'), run('12 of 40 buildings have no height on the map.'), run('Something once.')], 2);
  assert.equal(r.length, 1);
  assert.equal(r[0].runs, 2);
  assert.match(r[0].example, /buildings have no height/);
});

test('the draft report lists what recurs, most frequent first, and changes nothing by itself', () => {
  const runs = [run('A thing.', 'B thing.'), run('A thing.', 'B thing.'), run('A thing.')];
  const md = draftReport(runs, { min: 2 });
  assert.ok(md.indexOf('A thing') < md.indexOf('B thing'));
  assert.match(md, /3 of 3 runs/);
  assert.match(md, /Nothing here changes the factory/);
});
