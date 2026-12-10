import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const run = (args, env) => spawnSync(process.execPath, ['run-agent.mjs', ...args], { cwd: import.meta.dirname, encoding: 'utf8', env: { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT, ...env } });

test('pattern B will not start without the model switched on, a key, and --spend', () => {
  for (const [args, env] of [
    [['Goodale Park, Columbus'], {}],
    [['Goodale Park, Columbus', '--spend'], { MODEL_MODE: 'claude' }],
    [['Goodale Park, Columbus'], { MODEL_MODE: 'claude', ANTHROPIC_API_KEY: 'sk-test' }],
  ]) {
    const r = run(args, env);
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stderr, /spends real money/);
  }
});
