import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import path from 'node:path';
import { createApp } from '../server/app.mjs';
import { openStore } from '../factory/store.mjs';
import { openLedger } from '../factory/ledger.mjs';
import { testConfig } from './helpers.mjs';

// Each guess sends its headers at once and its body later, so all of them are in flight before any is checked.
function slowGuess(port, pw, release) {
  return new Promise(resolve => {
    const body = `password=${encodeURIComponent(pw)}`;
    const s = net.connect(port, '127.0.0.1', () => {
      s.write(`POST /login HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nOrigin: http://127.0.0.1:${port}\r\nContent-Type: application/x-www-form-urlencoded\r\nContent-Length: ${body.length}\r\nConnection: close\r\n\r\n`);
      release.then(() => s.write(body));
    });
    s.once('data', d => { resolve(+String(d).split(' ')[1]); s.destroy(); }); s.on('error', () => resolve(0));
  });
}

test('guesses sent all at once are counted before they are checked', async () => {
  const cfg = testConfig({ password: 'right one', sessionSecret: 'x'.repeat(40) });
  const store = openStore(cfg.dataDir);
  const server = createApp({ cfg, store, ledger: openLedger(path.join(cfg.dataDir, 'l.json'), cfg), queue: { waiting: () => 0 } }).listen(0);
  await new Promise(r => server.once('listening', r));
  const port = server.address().port;
  try {
  let go; const release = new Promise(r => { go = r; });
  const pending = Array.from({ length: 40 }, () => slowGuess(port, 'wrong', release));
  await new Promise(r => setTimeout(r, 300));
  go();
  const codes = await Promise.all(pending);
  assert.ok(codes.filter(c => c === 401).length <= 10, `only ten guesses checked, got ${codes.filter(c => c === 401).length}`);
  const last = await slowGuess(port, 'right one', Promise.resolve());
  assert.equal(last, 429);
  } finally { server.closeAllConnections(); server.close(); }
});
