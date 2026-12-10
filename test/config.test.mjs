import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../factory/config.mjs';

test('the model is off unless MODEL_MODE=claude and a key are both set', () => {
  assert.equal(loadConfig({}).modelMode, 'off');
  assert.equal(loadConfig({ ANTHROPIC_API_KEY: 'k' }).modelMode, 'off');
  assert.equal(loadConfig({ MODEL_MODE: 'claude' }).modelMode, 'off');
  assert.equal(loadConfig({ MODEL_MODE: 'claude', ANTHROPIC_API_KEY: 'k' }).modelMode, 'claude');
});

test('the budget defaults to $100 in total and well under a dollar a drawing', () => {
  const c = loadConfig({});
  assert.equal(c.totalCapUsd, 100);
  assert.ok(c.runCapUsd <= 1);
});

test('hosted, it will not start without a password and a long session secret', () => {
  const hosted = { PORT: '10000', NODE_ENV: 'production' };
  assert.throws(() => loadConfig(hosted), /SITE_PASSWORD/);
  assert.throws(() => loadConfig({ ...hosted, SITE_PASSWORD: 'p' }), /SESSION_SECRET/);
  assert.equal(loadConfig({ ...hosted, SITE_PASSWORD: 'p', SESSION_SECRET: 'x'.repeat(32) }).hosted, true);
});
