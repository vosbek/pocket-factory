import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeQueue } from '../factory/queue.mjs';
import { openStore } from '../factory/store.mjs';
import { testConfig } from './helpers.mjs';

const tick = () => new Promise(r => setTimeout(r, 20));

test('runs go one at a time, in the order asked', async () => {
  const cfg = testConfig({ runsPerDay: 10, queueMax: 10 });
  const store = openStore(cfg.dataDir), seen = [];
  let active = 0, most = 0;
  const q = makeQueue({ cfg, store, runner: async ({ id, text }) => { active++; most = Math.max(most, active); seen.push(text); await tick(); store.update(id, { status: 'done' }); active--; } });
  for (const t of ['one', 'two', 'three']) assert.equal(q.submit(t).ok, true);
  await q.idle();
  assert.deepEqual(seen, ['one', 'two', 'three']);
  assert.equal(most, 1);
});

test('the daily limit and the queue limit refuse with a reason', async () => {
  const cfg = testConfig({ runsPerDay: 2, queueMax: 10 });
  const store = openStore(cfg.dataDir);
  const q = makeQueue({ cfg, store, runner: async ({ id }) => { await tick(); store.update(id, { status: 'done' }); } });
  q.submit('a'); q.submit('b');
  const r = q.submit('c');
  assert.equal(r.ok, false); assert.match(r.reason, /today/);
  await q.idle();
  const cfg2 = testConfig({ runsPerDay: 10, queueMax: 1 });
  const s2 = openStore(cfg2.dataDir);
  const q2 = makeQueue({ cfg: cfg2, store: s2, runner: async ({ id }) => { await tick(); s2.update(id, { status: 'done' }); } });
  q2.submit('a'); q2.submit('b');
  const r2 = q2.submit('c');
  assert.equal(r2.ok, false); assert.match(r2.reason, /queue/);
  await q2.idle();
});

test('what was typed is never written to the run record', async () => {
  const cfg = testConfig();
  const store = openStore(cfg.dataDir);
  const q = makeQueue({ cfg, store, runner: async ({ id }) => { store.update(id, { status: 'done' }); } });
  const { id } = q.submit('42 Secret Lane');
  await q.idle();
  assert.doesNotMatch(JSON.stringify(store.get(id)), /Secret/);
});

test('after a restart, runs that never finished are closed with a plain reason', async () => {
  const cfg = testConfig();
  const store = openStore(cfg.dataDir);
  const a = store.create(), b = store.create();
  store.update(b.id, { status: 'running' });
  makeQueue({ cfg, store, runner: async () => {} });
  for (const id of [a.id, b.id]) {
    assert.equal(store.get(id).status, 'failed');
    assert.match(store.get(id).reason, /restarted/);
  }
});
