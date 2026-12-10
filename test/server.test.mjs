import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import path from 'node:path';
import { createApp } from '../server/app.mjs';
import { openStore } from '../factory/store.mjs';
import { openLedger } from '../factory/ledger.mjs';
import { makeQueue } from '../factory/queue.mjs';
import { testConfig } from './helpers.mjs';

let server, base, store, cfg, typed = [];
before(async () => {
  cfg = testConfig({ password: 'open sesame', sessionSecret: 'x'.repeat(40) });
  store = openStore(cfg.dataDir);
  const ledger = openLedger(path.join(cfg.dataDir, 'ledger.json'), cfg);
  const queue = makeQueue({ cfg, store, runner: async ({ id, text }) => { typed.push(text);
    store.update(id, { status: 'done', label: 'Goodale Park, Columbus', steps: [], issues: [{ status: 'fixed', text: 'ok' }] });
    store.publish(id, '<!doctype html><title>drawing</title>'); fs.writeFileSync(store.picturePath(id), Buffer.from([0x89, 0x50])); } });
  server = createApp({ cfg, store, ledger, queue }).listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const login = async (password = 'open sesame') => fetch(base + '/login', { method: 'POST', redirect: 'manual',
  headers: { 'content-type': 'application/x-www-form-urlencoded', origin: base }, body: new URLSearchParams({ password }) });
const cookieOf = res => res.headers.get('set-cookie')?.split(';')[0];
const api = (p, cookie, opts = {}) => fetch(base + p, { ...opts, headers: { cookie, origin: base, 'content-type': 'application/json', ...(opts.headers || {}) } });

test('without the password you get the sign-in page and nothing else', async () => {
  const home = await fetch(base + '/');
  assert.equal(home.status, 200);
  assert.match(await home.text(), /type="password"/);
  assert.equal((await fetch(base + '/api/runs')).status, 401);
  assert.equal((await fetch(base + '/board.js')).status, 401);
});

test('the wrong password is refused; the right one sets a locked-down cookie', async () => {
  assert.equal((await login('nope')).status, 401);
  const ok = await login();
  assert.equal(ok.status, 303);
  const c = ok.headers.get('set-cookie');
  assert.match(c, /HttpOnly/); assert.match(c, /SameSite=Lax/);
  assert.equal((await api('/api/runs', cookieOf(ok))).status, 200);
});

test('a forged cookie is not a session', async () => {
  assert.equal((await api('/api/runs', 'pf=9999999999999.forged')).status, 401);
});

test('asking for a drawing queues it, and what was typed never comes back out', async () => {
  const cookie = cookieOf(await login());
  const res = await api('/api/runs', cookie, { method: 'POST', body: JSON.stringify({ place: '42 Hidden Road, Columbus' }) });
  assert.equal(res.status, 202);
  const { id } = await res.json();
  await new Promise(r => setTimeout(r, 50));
  assert.deepEqual(typed, ['42 Hidden Road, Columbus']);
  const list = await (await api('/api/runs', cookie)).text();
  assert.doesNotMatch(list, /Hidden/);
  const one = await (await api(`/api/runs/${id}`, cookie)).json();
  assert.equal(one.status, 'done'); assert.ok(one.share);
});

test('a request from another site is refused', async () => {
  const cookie = cookieOf(await login());
  const res = await fetch(base + '/api/runs', { method: 'POST', headers: { cookie, origin: 'https://evil.example', 'content-type': 'application/json' }, body: '{"place":"Paris"}' });
  assert.equal(res.status, 403);
});

test('a refused place answers 400 with the reason', async () => {
  const cookie = cookieOf(await login());
  const res = await api('/api/runs', cookie, { method: 'POST', body: JSON.stringify({ place: 'x' }) });
  assert.equal(res.status, 400);
  assert.match((await res.json()).reason, /three letters/);
});

test('a share link opens the drawing without the password, with a strict content policy', async () => {
  const r = store.list().find(x => x.share);
  const res = await fetch(`${base}/d/${r.share}`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-security-policy'), /connect-src 'none'/);
  assert.equal((await fetch(`${base}/d/not-a-real-token-at-all-xx`)).status, 404);
});

test('the download comes as a file', async () => {
  const cookie = cookieOf(await login());
  const r = store.list().find(x => x.share);
  const res = await api(`/api/runs/${r.id}/drawing?download=1`, cookie);
  assert.match(res.headers.get('content-disposition'), /attachment; filename="pocket-city-goodale-park-columbus\.html"/);
});

test('the budget is public to signed-in people, and says whether the model is on', async () => {
  const cookie = cookieOf(await login());
  const b = await (await api('/api/budget', cookie)).json();
  assert.deepEqual(Object.keys(b).sort(), ['cap', 'left', 'model', 'reserved', 'spent']);
  assert.equal(b.model, 'off');
});

test('every answer carries the safety headers', async () => {
  const res = await fetch(base + '/');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  // no-referrer would make browsers send Origin: null on the sign-in form, and the same-origin check would refuse it
  assert.equal(res.headers.get('referrer-policy'), 'same-origin');
  assert.match(res.headers.get('x-frame-options'), /SAMEORIGIN/);
});

test('a drawing runs in a sandbox, so its scripts cannot reach the board', async () => {
  const r = store.list().find(x => x.share);
  const res = await fetch(`${base}/d/${r.share}`);
  assert.match(res.headers.get('content-security-policy'), /sandbox allow-scripts(;|$)/);
  const cookie = cookieOf(await login());
  const own = await api(`/api/runs/${r.id}/drawing`, cookie);
  assert.match(own.headers.get('content-security-policy'), /sandbox allow-scripts/);
});

test('the picture of a run that is not done is never served', async () => {
  const cookie = cookieOf(await login());
  const r = store.create();
  fs.writeFileSync(store.picturePath(r.id), Buffer.from([0x89, 0x50]));
  assert.equal((await api(`/api/runs/${r.id}/picture`, cookie)).status, 404);
});

test('a drawing may start its own worker: without one it cannot draw', async () => {
  const r = store.list().find(x => x.share);
  const csp = (await fetch(`${base}/d/${r.share}`)).headers.get('content-security-policy');
  assert.match(csp, /worker-src blob:/);
  assert.doesNotMatch(csp, /unsafe-eval/);
});

// last: it locks sign-in for the rest of the file
test('ten wrong passwords in a row lock sign-in for a while', async () => {
  for (let i = 0; i < 10; i++) await login('wrong');
  assert.equal((await login()).status, 429);
});
