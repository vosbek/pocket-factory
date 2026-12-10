import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { makeJudgment, OFF_LOOK } from '../factory/judgment.mjs';
import { openLedger } from '../factory/ledger.mjs';

const cfg = { modelMode: 'claude', researchModel: 'claude-sonnet-5-5', judgeModel: 'claude-haiku-5-5', maxSearches: 3 };
const ledger = (cap = 100, run = 1) => openLedger(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pf-j-')), 'l.json'), { totalCapUsd: cap, runCapUsd: run });
const ctx = { run: 'r1', label: 'Short North, Columbus', cc: 'us', lat: 39.98, area: false };

// a stand-in for the Anthropic client: records each request and answers with the given message
function fakeClient(answer) {
  const calls = [];
  return { calls, messages: { create: async body => { calls.push(body); return typeof answer === 'function' ? answer(body) : answer; } } };
}
const search = urls => ({ type: 'web_search_tool_result', tool_use_id: 't', content: urls.map(url => ({ type: 'web_search_result', url, title: 't', encrypted_content: '', page_age: null })) });
const text = obj => ({ type: 'text', text: JSON.stringify(obj) });
const usage = { input_tokens: 20_000, output_tokens: 1_500, server_tool_use: { web_search_requests: 2 } };
const LOOK = { facade: 'brick', wall: ['#a8573f', '#b5654b'], roof: 'flat', roofColour: '#c8c4b8', levels: 3,
  seasons: [
    { id: 'summer', label: 'Summer', leaves: 'summer', wet: false, snow: false, coats: false, umbrellas: false, wx: '',
      note: { text: 'Summers are warm and humid.', source: 'Climate of Columbus', url: 'https://en.wikipedia.org/wiki/Climate_of_Columbus,_Ohio' } },
    { id: 'winter', label: 'Winter', leaves: 'bare', wet: false, snow: true, coats: true, umbrellas: false, wx: 'snow',
      note: { text: 'Snow falls most winters.', source: 'A made-up page', url: 'https://example.com/never-searched' } }],
  months: ['winter', 'winter', 'summer', 'summer', 'summer', 'summer', 'summer', 'summer', 'summer', 'summer', 'winter', 'winter'],
  notes: [] };

test('with the model off, no client is ever made and the look is the plain default', async () => {
  const J = makeJudgment({ ...cfg, modelMode: 'off' }, ledger(), { client: () => { throw new Error('client made'); } });
  const r = await J.research(ctx);
  assert.deepEqual(r.look, OFF_LOOK(ctx));
  assert.equal(r.usd, 0);
  assert.equal(r.issues[0].status, 'not-done');
  assert.match(r.issues[0].text, /model is switched off/);
});

test('research asks Sonnet with at most three web searches and sees only the clean label', async () => {
  const c = fakeClient({ stop_reason: 'end_turn', usage, content: [search(['https://en.wikipedia.org/wiki/Climate_of_Columbus,_Ohio']), text(LOOK)] });
  const J = makeJudgment(cfg, ledger(), { client: () => c });
  await J.research({ ...ctx, secret: '42 Elm Street' });
  const body = c.calls[0];
  assert.equal(body.model, 'claude-sonnet-5-5');
  assert.ok(body.max_tokens <= 4000);
  assert.deepEqual(body.tools, [{ type: 'web_search_20260318', name: 'web_search', max_uses: 3 }]);
  assert.equal(body.output_config.format.type, 'json_schema');
  assert.match(JSON.stringify(body.messages), /Short North, Columbus/);
  assert.doesNotMatch(JSON.stringify(body), /Elm/);
});

test('a season whose source was never searched is dropped, and the person is told', async () => {
  const c = fakeClient({ stop_reason: 'end_turn', usage, content: [search(['https://en.wikipedia.org/wiki/Climate_of_Columbus,_Ohio']), text(LOOK)] });
  const L = ledger();
  const r = await makeJudgment(cfg, L, { client: () => c }).research(ctx);
  assert.deepEqual(r.look.seasons.map(s => s.id), ['summer']);
  assert.ok(r.look.months.every(m => m === 'summer'), 'months point only at seasons that survived');
  assert.ok(r.issues.some(i => i.status === 'fixed' && /source/.test(i.text)));
  assert.equal(r.usd.toFixed(3), (0.04 + 0.015 + 0.02).toFixed(3));
  assert.equal(L.state().spent.toFixed(3), r.usd.toFixed(3), 'settled in the ledger');
});

test('colours and numbers out of range never reach the drawing', async () => {
  const bad = { ...LOOK, wall: ['red; background:url(x)', '#123456'], levels: 400, facade: 'castle' };
  const c = fakeClient({ stop_reason: 'end_turn', usage, content: [search(['https://en.wikipedia.org/wiki/Climate_of_Columbus,_Ohio']), text(bad)] });
  const r = await makeJudgment(cfg, ledger(), { client: () => c }).research(ctx);
  assert.deepEqual(r.look.wall, ['#123456']);
  assert.ok(r.look.levels <= 12);
  assert.equal(r.look.facade, OFF_LOOK(ctx).facade);
});

test('when the budget says no, the call is never sent', async () => {
  const c = fakeClient(() => { throw new Error('sent'); });
  const r = await makeJudgment(cfg, ledger(0.05), { client: () => c }).research(ctx);
  assert.equal(c.calls.length, 0);
  assert.equal(r.usd, 0);
  assert.match(r.issues[0].text, /budget/);
});

test('a refusal or broken answer falls back to the default look and is still paid for', async () => {
  const c = fakeClient({ stop_reason: 'refusal', usage, content: [] });
  const L = ledger();
  const r = await makeJudgment(cfg, L, { client: () => c }).research(ctx);
  assert.deepEqual(r.look, OFF_LOOK(ctx));
  assert.ok(L.state().spent > 0);
  assert.equal(L.state().reserved, 0);
});

test('an error from the API settles at the reserved worst case, never leaves the budget open', async () => {
  const c = fakeClient(() => { throw Object.assign(new Error('overloaded'), { status: 529 }); });
  const L = ledger();
  const r = await makeJudgment(cfg, L, { client: () => c }).research(ctx);
  assert.equal(L.state().reserved, 0);
  assert.ok(r.issues.some(i => i.status === 'not-done'));
});

test('the picture check uses Haiku, sends the picture, and turns its notes into issues with allowed fixes only', async () => {
  const c = fakeClient({ stop_reason: 'end_turn', usage: { input_tokens: 2000, output_tokens: 300 },
    content: [text({ issues: [{ text: 'Walls look grey for a brick district.', knob: 'wall', value: '#a8573f' },
                              { text: 'Add a dragon.', knob: 'none', value: '' },
                              { text: 'Make it explode.', knob: 'script', value: 'alert(1)' }] })] });
  const r = await makeJudgment(cfg, ledger(), { client: () => c }).checkPicture(ctx, Buffer.from('png'));
  assert.equal(c.calls[0].model, 'claude-haiku-5-5');
  assert.equal(c.calls[0].messages[0].content[0].type, 'image');
  assert.deepEqual(r.fixes, [{ knob: 'wall', value: '#a8573f' }]);
  assert.equal(r.issues.length, 2, 'the script one is dropped');
});

import { CLIENT_OPTIONS, RESEARCH_WORST_USD } from '../factory/judgment.mjs';

test('the real client never retries on its own: a retried call could be billed and never settled', () => {
  assert.equal(CLIENT_OPTIONS.maxRetries, 0);
});

test('research reserves for many rounds of search results, and still fits in one drawing\'s limit', () => {
  assert.ok(RESEARCH_WORST_USD >= 0.6, 'web search results are re-read on every round');
  assert.ok(RESEARCH_WORST_USD < 0.75);
});
