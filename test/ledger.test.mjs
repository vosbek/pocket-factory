import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { openLedger, costOf, worstCase } from '../factory/ledger.mjs';

const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pf-ledger-')), 'ledger.json');

test('a reservation that would pass the total cap is refused, counting what others have reserved', () => {
  const L = openLedger(tmp(), { totalCapUsd: 1, runCapUsd: 1 });
  const a = L.reserve('run-a', 0.6); assert.equal(a.ok, true);
  const b = L.reserve('run-b', 0.6); assert.equal(b.ok, false);
  assert.match(b.reason, /budget/i);
  L.settle(a.id, 0.2);
  assert.equal(L.reserve('run-b', 0.6).ok, true, 'room again once the first call cost less than it reserved');
});

test('one run cannot spend more than the run cap', () => {
  const L = openLedger(tmp(), { totalCapUsd: 100, runCapUsd: 0.5 });
  const a = L.reserve('run-a', 0.3); L.settle(a.id, 0.3);
  assert.equal(L.reserve('run-a', 0.3).ok, false);
  assert.equal(L.reserve('run-b', 0.3).ok, true);
});

test('the ledger survives a restart, and a reservation left open by a crash counts as spent', () => {
  const f = tmp();
  const L = openLedger(f, { totalCapUsd: 1, runCapUsd: 1 });
  L.settle(L.reserve('run-a', 0.3).id, 0.25);
  L.reserve('run-b', 0.4);                        // the process dies here
  const M = openLedger(f, { totalCapUsd: 1, runCapUsd: 1 });
  assert.equal(M.state().reserved, 0);
  assert.equal(Math.round(M.state().spent * 100), 65);
});

test('release gives a reservation back without spending', () => {
  const L = openLedger(tmp(), { totalCapUsd: 1, runCapUsd: 1 });
  L.release(L.reserve('run-a', 0.9).id);
  assert.deepEqual(L.state(), { spent: 0, reserved: 0, cap: 1, left: 1 });
});

test('costs come from the usage the API reports, at the model reference prices', () => {
  const usd = costOf('claude-sonnet-5-5', { input_tokens: 10_000, output_tokens: 1_000, cache_read_input_tokens: 0,
    cache_creation_input_tokens: 0, server_tool_use: { web_search_requests: 2 } });
  assert.equal(usd.toFixed(4), (0.02 + 0.01 + 0.02).toFixed(4));
  assert.equal(costOf('claude-haiku-5-5', { input_tokens: 2_000, output_tokens: 500 }).toFixed(6), '0.000450');
});

test('an unknown model is refused rather than priced at zero', () => {
  assert.throws(() => costOf('claude-mystery', { input_tokens: 1, output_tokens: 1 }), /price/);
  assert.throws(() => worstCase('claude-mystery', 1, 1, 0), /price/);
});

test('the worst case is what the call could cost at most', () => {
  assert.equal(worstCase('claude-sonnet-5-5', 60_000, 3_000, 3).toFixed(2), (0.12 + 0.03 + 0.03).toFixed(2));
});

test('an unreadable ledger stops the factory instead of starting again from $0', () => {
  const f = tmp();
  fs.writeFileSync(f, '{"spent": 99.5, broken');
  assert.throws(() => openLedger(f, { totalCapUsd: 100, runCapUsd: 1 }), /ledger/i);
  assert.equal(fs.readFileSync(f, 'utf8'), '{"spent": 99.5, broken', 'the evidence is left as it was');
});

test('a safety margin is kept below the cap for a call that costs more than its worst case', () => {
  const L = openLedger(tmp(), { totalCapUsd: 10, runCapUsd: 10, marginUsd: 1 });
  assert.equal(L.reserve('a', 9.5).ok, false);
  assert.equal(L.reserve('a', 9).ok, true);
});
